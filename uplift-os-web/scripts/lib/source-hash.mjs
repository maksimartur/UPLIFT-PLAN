/**
 * One fingerprint of the code: a SHA-256 over the contents of every file that decides what the
 * build is and what the checks test.
 *
 * scripts/run-tests.mjs records it in handoff/test-results.json when the checks start, and
 * scripts/build.mjs records it in the build info of the file it writes. When the two differ,
 * the embedded results came from an earlier version of the code, whatever the clocks say.
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

/** Folders and files that go into the fingerprint, relative to the project root. */
export const HASHED = ['src', 'tests', 'scripts', 'assets', 'package.json', 'tsconfig.json', 'playwright.config.ts'];

function walk(root, rel, out) {
  const full = path.join(root, rel);
  if (!fs.existsSync(full)) return;
  const stat = fs.statSync(full);
  if (stat.isFile()) {
    out.push(rel);
    return;
  }
  if (!stat.isDirectory()) return;
  for (const entry of fs.readdirSync(full, { withFileTypes: true })) {
    // Dot files (editor swap files, .DS_Store) and installed packages are not the code.
    if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
    walk(root, path.posix.join(rel, entry.name), out);
  }
}

/** The files that are fingerprinted, as sorted project-relative paths with forward slashes. */
export function hashedFiles(root) {
  const out = [];
  for (const rel of HASHED) walk(root, rel, out);
  return out.sort();
}

/**
 * @param {string} root the project root
 * @returns {string} 16 hex characters
 */
export function sourceHash(root) {
  const hash = createHash('sha256');
  for (const rel of hashedFiles(root)) {
    const content = fs.readFileSync(path.join(root, rel));
    hash.update(`${rel}\0${content.length}\0`);
    hash.update(content);
  }
  return hash.digest('hex').slice(0, 16);
}
