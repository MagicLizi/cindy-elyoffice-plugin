import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export function resolveGhBin() {
  const candidates = [
    process.env.GH_BIN,
    join(homedir(), '.local/bin/gh'),
    '/opt/homebrew/bin/gh',
    '/usr/local/bin/gh',
    'gh',
  ].filter(Boolean);
  for (const candidate of candidates) {
    if (candidate === 'gh' || existsSync(candidate)) {
      return candidate;
    }
  }
  return 'gh';
}

export function runGh(args, opts = {}) {
  return execFileSync(resolveGhBin(), args, {
    encoding: 'utf8',
    maxBuffer: 20 * 1024 * 1024,
    ...opts,
  });
}
