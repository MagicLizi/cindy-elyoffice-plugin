#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { resolveGhBin } from './gh.mjs';

const ghBin = resolveGhBin();

const root = process.cwd();
const args = new Set(process.argv.slice(2));
const dryRun = args.has('--dry-run');
const shouldPush = args.has('--push');

function run(cmd, cmdArgs, opts = {}) {
  return execFileSync(cmd, cmdArgs, {
    cwd: root,
    encoding: 'utf8',
    ...opts,
  });
}

// 1. Always run release-check first (with --require-bump unless dry-run)
const checkArgs = ['.cindy-automation/release-check.mjs'];
if (!dryRun) checkArgs.push('--require-bump');
run(process.execPath, checkArgs, { stdio: 'inherit' });

const manifest = JSON.parse(readFileSync(resolve(root, 'ghost.json'), 'utf8'));
const repo = manifest.githubRelease;
const version = manifest.version;
const tag = `v${version}`;
const cindyFile = `${manifest.id}-${version}.cindy`;
const cindyPath = resolve(root, cindyFile);

if (!repo) {
  console.error('ERROR: ghost.json missing githubRelease');
  process.exit(1);
}
if (!existsSync(cindyPath) || statSync(cindyPath).size === 0) {
  console.error(`ERROR: Expected packaged artifact not found or empty: ${cindyFile}`);
  process.exit(1);
}

// 2. Ensure working tree is clean (ignoring *.cindy which is gitignored)
const status = run('git', ['status', '--porcelain']).trim();
if (status) {
  console.error(`ERROR: Git working tree is not clean:\n${status}`);
  process.exit(1);
}

const branch = run('git', ['rev-parse', '--abbrev-ref', 'HEAD']).trim();
if (branch !== 'main') {
  console.error(`ERROR: Expected to release from branch 'main', current branch is '${branch}'`);
  process.exit(1);
}

if (shouldPush) {
  if (dryRun) {
    console.log('[dry-run] Would run: git push origin main');
  } else {
    run('git', ['push', 'origin', 'main'], { stdio: 'inherit' });
  }
} else {
  const ahead = run('git', ['rev-list', '--count', 'origin/main..HEAD']).trim();
  if (Number(ahead) > 0) {
    console.error(`ERROR: Local main is ahead of origin/main by ${ahead} commit(s). Push first or pass --push.`);
    process.exit(1);
  }
}

// 3. Check if GitHub release already exists
let existingUrl = null;
try {
  existingUrl = run(ghBin, ['release', 'view', tag, '--repo', repo, '--json', 'url', '--jq', '.url']).trim();
} catch {
  existingUrl = null;
}

if (existingUrl) {
  console.log(JSON.stringify({ ok: true, alreadyExists: true, tag, url: existingUrl }));
  process.exit(0);
}

const title = `${manifest.name} ${tag}`;
const notes = String(manifest.releaseNotes || '').trim();

if (dryRun) {
  console.log(
    JSON.stringify(
      {
        ok: true,
        dryRun: true,
        repo,
        tag,
        title,
        asset: cindyFile,
        notesPreview: notes.slice(0, 200),
      },
      null,
      2
    )
  );
  process.exit(0);
}

const url = run(ghBin, [
  'release',
  'create',
  tag,
  cindyFile,
  '--repo',
  repo,
  '--target',
  'main',
  '--title',
  title,
  '--notes',
  notes,
]).trim();

console.log(JSON.stringify({ ok: true, created: true, tag, url, asset: cindyFile }));
