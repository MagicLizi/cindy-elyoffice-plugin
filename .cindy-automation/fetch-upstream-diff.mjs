#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runGh } from './gh.mjs';

const root = process.cwd();
const statePath = resolve(root, '.cindy-automation/upstream-state.json');

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--from' && argv[i + 1]) out.from = argv[++i];
    else if (arg === '--to' && argv[i + 1]) out.to = argv[++i];
    else if (arg === '--repo' && argv[i + 1]) out.repo = argv[++i];
  }
  return out;
}

function ghJson(endpoint) {
  return JSON.parse(runGh(['api', endpoint]));
}

const args = parseArgs(process.argv.slice(2));
const state = JSON.parse(readFileSync(statePath, 'utf8'));
const repo = args.repo || state.upstreamRepo || 'ely-open-source/elyoffice';
const fromTag = args.from || state.lastHandledTag;

const release = args.to
  ? ghJson(`repos/${repo}/releases/tags/${encodeURIComponent(args.to)}`)
  : ghJson(`repos/${repo}/releases/latest`);

const toTag = release.tag_name;
const interestingPattern =
  /(cli|cmd|command|ipc|rpc|socket|pipe|manifest|release|sign|launcher|start|version|exit|protocol|ely-doc|ely-table|ely-show|ely-mark|ely-pdf|mcp|automation)/i;

let compareSummary = null;
if (fromTag && toTag && fromTag !== toTag) {
  try {
    const compare = ghJson(
      `repos/${repo}/compare/${encodeURIComponent(fromTag)}...${encodeURIComponent(toTag)}`
    );
    const files = Array.isArray(compare.files) ? compare.files : [];
    const interestingFiles = files
      .filter((f) => interestingPattern.test(f.filename))
      .slice(0, 40)
      .map((f) => ({
        filename: f.filename,
        status: f.status,
        additions: f.additions,
        deletions: f.deletions,
        patchPreview: typeof f.patch === 'string' ? f.patch.slice(0, 1800) : null,
      }));
    compareSummary = {
      status: compare.status,
      aheadBy: compare.ahead_by,
      totalCommits: compare.total_commits,
      commits: (compare.commits || []).slice(0, 80).map((c) => ({
        sha: c.sha.slice(0, 7),
        message: (c.commit?.message || '').split('\n')[0],
      })),
      totalFilesChanged: files.length,
      interestingFiles,
    };
  } catch (err) {
    compareSummary = {
      error: `Failed to compare ${fromTag}...${toTag}: ${err.message}`,
    };
  }
}

const digest = {
  repo,
  fromTag,
  toTag,
  releaseName: release.name,
  publishedAt: release.published_at,
  htmlUrl: release.html_url,
  draft: release.draft,
  prerelease: release.prerelease,
  assetNames: (release.assets || []).map((a) => a.name),
  body: release.body || '',
  compare: compareSummary,
};

console.log(JSON.stringify(digest, null, 2));
