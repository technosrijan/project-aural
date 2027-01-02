import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { gzipSync } from 'node:zlib';
import type { Version } from '../src/platform/update';

/** Not in the copy a phone keeps: what only iOS or nobody asks for, and what says which version is the newest. */
const LEFT_OUT = [/\.map$/, /^brand\/launch-/, /^fonts\/OFL/, /^sw\.js$/, /^version\.json$/];
const walk = (dir: string): string[] => readdirSync(dir).flatMap((f) => { const p = join(dir, f); return statSync(p).isDirectory() ? walk(p) : [p]; });

/** version.json: every file of the game a phone keeps, with a fingerprint of what is in it and about how much of it travels. */
export function versionOf(dir: string, at: number, id: string): Version {
  const files: Version['files'] = {};
  for (const p of walk(dir).sort()) {
    const name = relative(dir, p).split(sep).join('/');
    if (LEFT_OUT.some((n) => n.test(name))) continue;
    const body = readFileSync(p);
    files[name] = [createHash('sha256').update(body).digest('hex').slice(0, 32), /\.(js|css|html|txt|webmanifest|svg)$/.test(name) ? gzipSync(body).length : body.length];
  }
  return { at, id, files };
}
