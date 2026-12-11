#!/usr/bin/env node
// Set the version of bm-pdf-view, the one package on npm, and of every @bm-pdf-view/* workspace
// module it bundles (kept in lockstep, so the registry and the docs read one version).
//
//   node scripts/release/set-version.mjs 0.3.0-beta.1    (a leading "v" is accepted)
//
// Prints the npm dist-tag the version publishes under: `latest`, or the prerelease id
// (0.3.0-beta.1 → beta). Exported for release.mjs and the release workflow.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(import.meta.url), '../../..');
const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z.-]+)?$/;

/** `v1.2.3` or `1.2.3` → `1.2.3`; throws on anything that isn't semver. */
export function parseVersion(input) {
  const version = String(input ?? '').trim().replace(/^v/, '');
  if (!SEMVER.test(version)) throw new Error(`not a semver version: "${input}"`);
  return version;
}

/** The npm dist-tag: `latest` for a stable version, else the prerelease id (`beta`, `next`, `rc`, ...). */
export function distTag(version) {
  const pre = SEMVER.exec(version)?.[4];
  if (!pre) return 'latest';
  const id = pre.split('.')[0];
  // npm refuses a dist-tag that is itself a valid version range (`1`, `2.0`): fall back to `next`.
  return /^[a-z][0-9a-z-]*$/i.test(id) ? id.toLowerCase() : 'next';
}

/** package.json files of bm-pdf-view and the @bm-pdf-view/* modules. */
export function versionedManifests() {
  return execFileSync('git', ['ls-files', 'packages/**/package.json'], { cwd: root, encoding: 'utf8' })
    .trim()
    .split('\n')
    .filter((file) => {
      const { name } = JSON.parse(readFileSync(join(root, file), 'utf8'));
      return name === 'bm-pdf-view' || name?.startsWith('@bm-pdf-view/');
    });
}

export function setVersion(version) {
  const files = versionedManifests();
  for (const file of files) {
    const path = join(root, file);
    const text = readFileSync(path, 'utf8');
    const json = JSON.parse(text);
    if (json.version === version) continue;
    json.version = version;
    const indent = text.match(/^\{\n([ \t]+)/)?.[1] ?? '  ';
    writeFileSync(path, JSON.stringify(json, null, indent) + '\n');
  }
  return files;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const version = parseVersion(process.argv[2]);
    const files = setVersion(version);
    console.error(`set-version: ${version} in ${files.length} package.json files (dist-tag ${distTag(version)})`);
    console.log(distTag(version));
  } catch (error) {
    console.error(`set-version: ${error.message}\nusage: node scripts/release/set-version.mjs <version>`);
    process.exit(1);
  }
}
