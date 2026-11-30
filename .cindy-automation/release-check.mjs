#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runGh } from './gh.mjs';

const root = process.cwd();
const errors = [];
const warnings = [];

function parseArgs(argv) {
  const out = { requireBump: false, expectedUpstream: null };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--require-bump') out.requireBump = true;
    else if (arg === '--expected-upstream' && argv[i + 1]) {
      out.expectedUpstream = argv[++i];
    }
  }
  return out;
}

function compareSemver(a, b) {
  const pa = String(a).replace(/^v/, '').split('.').map(Number);
  const pb = String(b).replace(/^v/, '').split('.').map(Number);
  for (let i = 0; i < 3; i += 1) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

function readJson(relPath) {
  const full = resolve(root, relPath);
  if (!existsSync(full)) {
    errors.push(`Missing required file: ${relPath}`);
    return null;
  }
  try {
    return JSON.parse(readFileSync(full, 'utf8'));
  } catch (err) {
    errors.push(`Invalid JSON in ${relPath}: ${err.message}`);
    return null;
  }
}

const args = parseArgs(process.argv.slice(2));
const manifest = readJson('ghost.json');
const state = readJson('.cindy-automation/upstream-state.json');

if (manifest) {
  if (!/^\d+\.\d+\.\d+$/.test(String(manifest.version || ''))) {
    errors.push(`ghost.json version is not valid semver (X.Y.Z): ${manifest.version}`);
  }
  const notes = String(manifest.releaseNotes || '').trim();
  if (!notes) {
    errors.push('ghost.json releaseNotes must be a non-empty plain text string');
  } else {
    if (!/[A-Za-z]{4,}/.test(notes)) {
      warnings.push('ghost.json releaseNotes appears to be missing an English summary');
    }
    if (!/[\u4e00-\u9fff]{4,}/.test(notes)) {
      warnings.push('ghost.json releaseNotes appears to be missing a Chinese summary');
    }
  }

  for (const rel of [
    manifest.entry,
    manifest.icon,
    manifest.settingsHtml,
    manifest.node?.entry,
    ...(manifest.readme ? Object.values(manifest.readme) : []),
    ...(manifest.locales ? Object.values(manifest.locales) : []),
  ].filter(Boolean)) {
    if (!existsSync(resolve(root, rel))) {
      errors.push(`Referenced file does not exist: ${rel}`);
    }
  }

  const enLocale = manifest.locales?.en ? readJson(manifest.locales.en) : null;
  if (manifest.locales?.['zh-CN']) {
    readJson(manifest.locales['zh-CN']);
  }
  if (enLocale && Array.isArray(manifest.tools)) {
    const enTools = enLocale.tools || {};
    for (const tool of manifest.tools) {
      if (!enTools[tool.name]?.description) {
        warnings.push(`locales/en.json missing tool description for: ${tool.name}`);
      }
    }
  }

  if (args.requireBump && manifest.githubRelease) {
    try {
      const latestTag = runGh([
        'api',
        `repos/${manifest.githubRelease}/releases/latest`,
        '--jq',
        '.tag_name',
      ]).trim();
      if (latestTag && compareSemver(manifest.version, latestTag) <= 0) {
        errors.push(
          `ghost.json version (${manifest.version}) must be strictly greater than latest GitHub release (${latestTag})`
        );
      }
    } catch (err) {
      errors.push(`Failed to check latest GitHub release for ${manifest.githubRelease}: ${err.message}`);
    }
  }
}

if (state) {
  if (!state.lastHandledTag) {
    errors.push('.cindy-automation/upstream-state.json missing lastHandledTag');
  }
  if (args.expectedUpstream && state.lastHandledTag !== args.expectedUpstream) {
    errors.push(
      `upstream-state.json lastHandledTag (${state.lastHandledTag}) does not match expected (${args.expectedUpstream})`
    );
  }
}

try {
  const testDir = resolve(root, 'test');
  const testFiles = readdirSync(testDir)
    .filter((name) => name.endsWith('.test.cjs') || name.endsWith('.test.mjs') || name.endsWith('.test.js'))
    .sort()
    .map((name) => `test/${name}`);
  if (testFiles.length === 0) {
    errors.push('No test files found under test/');
  } else {
    execFileSync(process.execPath, ['--test', ...testFiles], {
      cwd: root,
      stdio: 'inherit',
    });
  }
} catch {
  errors.push('Unit tests failed');
}

for (const w of warnings) {
  console.warn(`WARN: ${w}`);
}

if (errors.length > 0) {
  for (const e of errors) {
    console.error(`ERROR: ${e}`);
  }
  process.exit(1);
}

console.log(
  JSON.stringify(
    {
      ok: true,
      version: manifest?.version,
      lastHandledTag: state?.lastHandledTag,
      warnings,
    },
    null,
    2
  )
);
