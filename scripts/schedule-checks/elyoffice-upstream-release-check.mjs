import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

const statePath = resolve(process.cwd(), '.cindy-automation/upstream-state.json');

function resolveGh() {
  const candidates = [
    process.env.GH_BIN,
    join(homedir(), '.local/bin/gh'),
    '/opt/homebrew/bin/gh',
    '/usr/local/bin/gh',
    'gh',
  ].filter(Boolean);
  for (const c of candidates) {
    if (c === 'gh' || existsSync(c)) return c;
  }
  return null;
}

function parseSemver(tag) {
  const m = String(tag || '').trim().match(/^v?(\d+)\.(\d+)\.(\d+)/);
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

function isNewer(candidate, baseline) {
  if (!baseline) return Boolean(candidate);
  if (candidate === baseline) return false;
  const a = parseSemver(candidate);
  const b = parseSemver(baseline);
  if (a && b) {
    for (let i = 0; i < 3; i += 1) {
      if (a[i] !== b[i]) return a[i] > b[i];
    }
    return false;
  }
  return candidate !== baseline;
}

async function fetchLatestRelease(repo) {
  const ghBin = resolveGh();
  if (ghBin) {
    try {
      const raw = execFileSync(ghBin, ['api', `repos/${repo}/releases/latest`], {
        encoding: 'utf8',
        timeout: 20000,
      });
      const data = JSON.parse(raw);
      if (data && typeof data.tag_name === 'string' && data.tag_name) {
        return {
          tag: data.tag_name.trim(),
          htmlUrl: data.html_url || `https://github.com/${repo}/releases/tag/${data.tag_name.trim()}`,
          publishedAt: data.published_at || null,
          draft: Boolean(data.draft),
          prerelease: Boolean(data.prerelease),
        };
      }
    } catch (err) {
      // Fall back to GitHub HTML redirect (no API rate limit) if gh fails
      console.error(`gh api fallback triggered: ${err.message}`);
    }
  }

  const res = await fetch(`https://github.com/${repo}/releases/latest`, {
    redirect: 'manual',
    headers: { 'User-Agent': 'cindy-elyoffice-plugin-precheck/1.0' },
  });
  if (res.status < 300 || res.status >= 400) {
    throw new Error(`Unexpected status from releases/latest: HTTP ${res.status}`);
  }
  const loc = res.headers.get('location') || '';
  const match = loc.match(/\/releases\/tag\/([^/?#]+)/);
  if (!match) {
    throw new Error(`Could not parse release tag from redirect location: ${loc}`);
  }
  const tag = decodeURIComponent(match[1]);
  return {
    tag,
    htmlUrl: loc.startsWith('http') ? loc : `https://github.com${loc}`,
    publishedAt: null,
    draft: false,
    prerelease: false,
  };
}

try {
  if (!existsSync(statePath)) {
    console.error(`Missing state file: ${statePath}`);
    process.exit(1);
  }
  const state = JSON.parse(readFileSync(statePath, 'utf8'));
  const repo = state.upstreamRepo || 'ely-open-source/elyoffice';
  const lastHandledTag = state.lastHandledTag || null;

  const latest = await fetchLatestRelease(repo);
  if (latest.draft || latest.prerelease) {
    console.log(`Latest release ${latest.tag} is draft/prerelease; skipping.`);
    console.log('CINDY_PRECHECK_OK');
    process.exit(2);
  }

  if (!isNewer(latest.tag, lastHandledTag)) {
    console.log(`No new ElyOffice release (latest=${latest.tag}, lastHandled=${lastHandledTag}).`);
    console.log('CINDY_PRECHECK_OK');
    process.exit(2);
  }

  console.log(`New ElyOffice release detected: ${lastHandledTag || 'none'} -> ${latest.tag}`);
  console.log(`Release URL: ${latest.htmlUrl}`);
  if (latest.publishedAt) console.log(`Published at: ${latest.publishedAt}`);
  console.log('CINDY_PRECHECK_OK');
  process.exit(0);
} catch (err) {
  console.error(`Pre-check failed: ${err?.stack || err?.message || String(err)}`);
  process.exit(1);
}
