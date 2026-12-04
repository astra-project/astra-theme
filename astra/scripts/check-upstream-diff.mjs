#!/usr/bin/env node
// Check that this branch departs from myst-theme only where
// astra/upstream.json says it does.
//
//   node astra/scripts/check-upstream-diff.mjs [vendor-ref]
//
// Every path that differs from the vendor branch must be either under an
// `owned` path, which upstream does not have, or listed in `modified`, the
// upstream files this repository adds or changes. A `modified` file that no
// longer differs is an error too, so the list stays exact: it is the whole
// surface a myst-theme upgrade can conflict with.
//
// The vendor ref defaults to the branch astra/upstream.json names, or its
// copy on origin, and must already be merged.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const git = (args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const tryGit = (args) => {
  try {
    return git(args);
  } catch {
    return undefined;
  }
};
const lines = (text) => text.split('\n').filter(Boolean);

const root = git(['rev-parse', '--show-toplevel']);
const config = JSON.parse(readFileSync(join(root, 'astra/upstream.json'), 'utf8'));
const vendor =
  process.argv[2] ??
  [config.vendorBranch, `origin/${config.vendorBranch}`].find((ref) =>
    tryGit(['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]),
  );
if (!vendor) {
  console.error(
    `Fetch ${config.vendorBranch} first: git fetch origin ${config.vendorBranch}:${config.vendorBranch}`,
  );
  process.exit(2);
}
if (tryGit(['merge-base', '--is-ancestor', vendor, 'HEAD']) === undefined) {
  console.error(`${vendor} is not merged into HEAD; merge it before checking the diff.`);
  process.exit(2);
}

const under = (path, prefix) => path === prefix || path.startsWith(`${prefix}/`);
const changed = lines(git(['-C', root, 'diff', '--name-only', '--no-renames', vendor, 'HEAD']));
const problems = [];

for (const path of changed) {
  if (!config.owned.some((owned) => under(path, owned)) && !config.modified.includes(path))
    problems.push(`${path} differs from upstream but is neither owned nor listed as modified`);
}
for (const path of config.modified) {
  if (!changed.includes(path)) problems.push(`${path} is listed as modified but matches upstream`);
}
for (const owned of config.owned) {
  const upstream = lines(git(['-C', root, 'ls-tree', '-r', '--name-only', vendor, '--', owned]));
  if (upstream.length) problems.push(`${owned} is owned but upstream has ${upstream[0]}`);
}

if (problems.length) {
  console.error(
    `The departure from ${vendor} is not the one astra/upstream.json records:\n  ${problems.join('\n  ')}`,
  );
  process.exit(1);
}
console.log(`${config.modified.length} upstream files modified, as astra/upstream.json records.`);
