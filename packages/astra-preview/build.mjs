#!/usr/bin/env node
// Render the demo paper with THIS checkout's theme and export it as a static
// site. The Preview workflow runs exactly this for every pull request, so a
// local run reproduces a preview.
//
//   node packages/astra-preview/build.mjs [options]
//
//   --content <dir|ref>   MyST project checkout, or a git ref of the repository
//                         refs.json names (default: the ref refs.json pins)
//   --mystra <file|url>   MySTRA bundle file or https URL (default: the bundle of
//                         the @astra-spec/mystra that packages/astra installs)
//   --out <dir>           output directory (default: packages/astra-preview/dist)
//   --cache <dir>         work directory for the template and the content
//                         (default: packages/astra-preview/.cache)
//   --base-url <path>     BASE_URL for hosting under a subpath, e.g. /pr-12
//   --keep-artifacts      keep binary science artifacts (.npy, .h5, ...) in the export
//   --serve               serve the export after building
//   --port <n>            port for --serve (default 4310)
//
// A --content value naming an existing directory is used as a local checkout:
// it is copied into the cache so the checkout itself is never modified.
// Anything else is fetched from the repository in refs.json as a branch, tag
// or commit. Content keeps its history so the SDK can read declared commits
// and provenance records.
//
// The chain, step by step:
//   1. package the template refs.json names with astra/scripts/package-theme.mjs,
//      which bundles @astra-spec/ui into the template's builds;
//   2. take the MySTRA plugin from the @astra-spec/mystra that packages/astra
//      installs, so the plugin that writes the publication and the module that
//      reads it are one release;
//   3. point the content's myst.yml at both and run `myst build --html`, which
//      crawls the theme into plain files;
//   4. prune artifacts the browser never loads, add robots/vercel config and a
//      manifest of what was built.
import { spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseDocument } from 'yaml';
import { serve } from './serve.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..');
const refs = JSON.parse(readFileSync(join(here, 'refs.json'), 'utf8'));

// --- arguments ---------------------------------------------------------------

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const index = args.indexOf(name);
  if (index < 0) return fallback;
  const value = args[index + 1];
  if (value === undefined || value.startsWith('--')) throw new Error(`${name} needs a value`);
  args.splice(index, 2);
  return value;
};
const flag = (name) => {
  const index = args.indexOf(name);
  if (index < 0) return false;
  args.splice(index, 1);
  return true;
};
const options = {
  content: option('--content', refs.content.ref),
  mystra: option('--mystra', undefined),
  out: resolve(option('--out', join(here, 'dist'))),
  cache: resolve(option('--cache', join(here, '.cache'))),
  baseUrl: option('--base-url', undefined),
  keepArtifacts: flag('--keep-artifacts'),
  serve: flag('--serve'),
  port: Number(option('--port', '4310')),
};
if (args.length) throw new Error(`unknown arguments: ${args.join(' ')}`);
const work = options.cache;

const isDirectory = (path) => existsSync(path) && statSync(path).isDirectory();
const isFile = (path) => existsSync(path) && statSync(path).isFile();
const isHttpsUrl = (value) => {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
};
// A ref is handed to `git fetch` as a positional argument, so it must not look
// like an option.
if (!isDirectory(options.content) && !/^[A-Za-z0-9][A-Za-z0-9._/+@~^-]*$/.test(options.content)) {
  throw new Error(
    `--content: "${options.content}" is neither a directory nor a git ref (branch, tag, or commit)`,
  );
}
if (options.mystra && !isFile(options.mystra) && !isHttpsUrl(options.mystra)) {
  throw new Error(`--mystra: "${options.mystra}" is neither a bundle file nor an https URL`);
}

// --- helpers -----------------------------------------------------------------

const rel = (path) => {
  const short = relative(root, path);
  return short.startsWith('..') ? path : short || '.';
};

function log(message) {
  console.log(`\n▶ ${message}`);
}

function run(command, argv, { cwd = root, env = {}, capture = false } = {}) {
  const result = spawnSync(command, argv, {
    cwd,
    env: { ...process.env, ...env },
    stdio: capture ? ['ignore', 'pipe', 'inherit'] : 'inherit',
    encoding: 'utf8',
  });
  if (result.status !== 0) {
    throw new Error(
      `\`${command} ${argv.join(' ')}\` failed in ${rel(cwd)} (exit ${result.status ?? result.signal})`,
    );
  }
  return result.stdout ?? '';
}

function git(cwd, ...argv) {
  return run('git', argv, { cwd, capture: true }).trim();
}

function describe(dir) {
  try {
    const sha = git(dir, 'rev-parse', '--short', 'HEAD');
    return git(dir, 'status', '--porcelain') ? `${sha}-dirty` : sha;
  } catch {
    return 'unversioned';
  }
}

// A dependency as packages/astra resolves it: the release this theme is built
// with, whatever the linker and whatever the package exports.
const astra = createRequire(join(root, 'packages/astra/package.json'));
function installedVersion(name) {
  for (const dir of astra.resolve.paths(name) ?? []) {
    const manifest = join(dir, name, 'package.json');
    if (isFile(manifest)) return JSON.parse(readFileSync(manifest, 'utf8')).version;
  }
  throw new Error(`${name} is not installed for packages/astra; run \`bun install\``);
}

// --- 1. package the template --------------------------------------------------

function packageTemplate() {
  const template = join(work, 'template');
  log(`theme: packaging the ${refs.template} template`);
  run(process.execPath, ['astra/scripts/package-theme.mjs', refs.template, '--out', template]);
  if (!isFile(join(template, 'template.yml'))) {
    throw new Error(`packaging left no template.yml in ${rel(template)}`);
  }
  return template;
}

// --- 2. the MySTRA plugin -----------------------------------------------------

function resolvePlugin() {
  if (!options.mystra) {
    return {
      plugin: astra.resolve('@astra-spec/mystra/mystra.mjs'),
      label: installedVersion('@astra-spec/mystra'),
    };
  }
  const plugin = isHttpsUrl(options.mystra) ? options.mystra : resolve(options.mystra);
  return { plugin, label: plugin };
}

// --- 3. export the MyST project -----------------------------------------------

// Entries never copied from a local checkout into the work copy.
const SKIP = new Set([
  'node_modules',
  '.git',
  '_build',
  '.cache',
  'build',
  'dist',
  '.deploy',
  '.turbo',
]);

// Materialise the content under <cache>/content. A local checkout is copied, a
// ref is fetched from its repository. MyST's _build cache in the work copy
// survives across runs so repeated local builds skip the slow parts.
function materialize(source, repository) {
  const dir = join(work, 'content');
  mkdirSync(dir, { recursive: true });
  if (isDirectory(source)) {
    const from = resolve(source);
    log(`content: copying ${from}`);
    for (const entry of readdirSync(dir)) {
      if (entry !== '_build') rmSync(join(dir, entry), { recursive: true, force: true });
    }
    cpSync(from, dir, {
      recursive: true,
      verbatimSymlinks: true,
      filter: (path) => path === from || !SKIP.has(basename(path)),
    });
    return { dir, label: `${rel(from)} (${describe(from)})` };
  }
  log(`content: fetching ${source} from ${repository}`);
  if (!existsSync(join(dir, '.git'))) run('git', ['init', '-q'], { cwd: dir });
  const depth = existsSync(join(dir, '.git/shallow')) ? ['--unshallow'] : [];
  run('git', ['fetch', '-q', ...depth, repository, source], { cwd: dir });
  run('git', ['checkout', '-q', '--force', '--detach', 'FETCH_HEAD'], { cwd: dir });
  run('git', ['clean', '-fdxq', '-e', '_build'], { cwd: dir });
  const sha = git(dir, 'rev-parse', '--short', 'HEAD');
  return { dir, label: source.startsWith(sha) ? sha : `${source} (${sha})` };
}

function mystBinary() {
  const manifest = createRequire(import.meta.url).resolve('mystmd/package.json');
  const { bin } = JSON.parse(readFileSync(manifest, 'utf8'));
  return join(dirname(manifest), typeof bin === 'string' ? bin : bin.myst);
}

function exportSite(template, plugin) {
  const content = materialize(options.content, refs.content.repository);
  // Snapshot local files on top of the source history so pins and generation
  // commits remain readable. A plain directory starts its own snapshot.
  if (!existsSync(join(content.dir, '.git'))) {
    const from = resolve(options.content);
    if (existsSync(join(from, '.git'))) {
      git(content.dir, 'clone', '--quiet', '--bare', '--shared', from, '.git');
      git(content.dir, 'config', 'core.bare', 'false');
    } else {
      git(content.dir, 'init', '--quiet');
    }
    run('git', ['-c', 'core.excludesFile=/dev/null', 'add', '--all'], { cwd: content.dir });
    run(
      'git',
      [
        '-c',
        'user.name=ASTRA preview',
        '-c',
        'user.email=preview@astra.invalid',
        '-c',
        'commit.gpgSign=false',
        'commit',
        '--allow-empty',
        '--quiet',
        '--message',
        'Snapshot preview content',
      ],
      {
        cwd: content.dir,
        env: {
          GIT_AUTHOR_DATE: '2026-01-01T00:00:00Z',
          GIT_COMMITTER_DATE: '2026-01-01T00:00:00Z',
        },
      },
    );
  }
  const configPath = join(content.dir, 'myst.yml');
  if (!isFile(configPath)) throw new Error(`no myst.yml in ${rel(content.dir)}`);
  const config = parseDocument(readFileSync(configPath, 'utf8'));
  config.setIn(['site', 'template'], template);
  // The content's own MySTRA pin, if it has one, gives way to this build's.
  const plugins = config.getIn(['project', 'plugins']);
  const isMystra = (item) => typeof item?.value === 'string' && item.value.includes('mystra');
  const node = config.createNode(plugin.plugin);
  if (plugins?.items?.some(isMystra)) {
    plugins.items = plugins.items.map((item) => (isMystra(item) ? node : item));
  } else {
    config.addIn(['project', 'plugins'], node);
  }
  writeFileSync(configPath, config.toString());
  // Keep _build/cache (DOI lookups, plugin download) but drop the rendered site:
  // MyST only ever adds to _build/site/public, so a reused work copy would
  // otherwise export artifacts left over from a previous content revision.
  for (const stale of ['_build/html', '_build/site', '_build/templates']) {
    rmSync(join(content.dir, stale), { recursive: true, force: true });
  }
  log(`content: myst build --html${options.baseUrl ? ` (BASE_URL=${options.baseUrl})` : ''}`);
  run(process.execPath, [mystBinary(), 'build', '--html'], {
    cwd: content.dir,
    env: options.baseUrl ? { BASE_URL: options.baseUrl } : {},
  });
  const html = join(content.dir, '_build/html');
  if (!isFile(join(html, 'index.html'))) {
    throw new Error(`myst build --html produced no index.html in ${rel(html)}`);
  }
  return { ...content, html };
}

// --- 4. finalize ----------------------------------------------------------------

// Binary science artifacts that MyST copies alongside the bindings; the browser
// never loads them and they dominate the export size.
const ARTIFACT_EXTENSIONS = new Set([
  '.npy',
  '.npz',
  '.h5',
  '.hdf5',
  '.fits',
  '.parquet',
  '.pkl',
  '.pickle',
  '.nc',
  '.zarr',
  '.feather',
  '.arrow',
  '.mat',
]);

function prune(dir) {
  let count = 0;
  let bytes = 0;
  for (const entry of readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !ARTIFACT_EXTENSIONS.has(extname(entry.name))) continue;
    const file = join(entry.parentPath ?? entry.path, entry.name);
    bytes += statSync(file).size;
    rmSync(file);
    count += 1;
  }
  if (count) {
    console.log(
      `  pruned ${count} artifact files (${(bytes / 1e6).toFixed(1)} MB); pass --keep-artifacts to keep them`,
    );
  }
}

function finalize({ theme, content, plugin }) {
  log(`writing ${rel(options.out)}`);
  rmSync(options.out, { recursive: true, force: true });
  cpSync(content.html, options.out, { recursive: true });
  if (!options.keepArtifacts) prune(options.out);
  // Previews must never be indexed as a copy of the real publication.
  writeFileSync(join(options.out, 'robots.txt'), 'User-agent: *\nDisallow: /\n');
  writeFileSync(
    join(options.out, 'vercel.json'),
    `${JSON.stringify(
      {
        trailingSlash: false,
        headers: [{ source: '/(.*)', headers: [{ key: 'X-Robots-Tag', value: 'noindex' }] }],
      },
      null,
      2,
    )}\n`,
  );
  const clean = (text) =>
    String(text)
      .replace(/\p{Cc}/gu, ' ')
      .trim();
  const manifest = {
    builtAt: new Date().toISOString(),
    theme: clean(theme),
    template: clean(refs.template),
    ui: clean(installedVersion('@astra-spec/ui')),
    sdk: clean(installedVersion('@astra-spec/sdk')),
    mystra: clean(plugin.label),
    content: clean(content.label),
  };
  manifest.summary = `astra-theme ${manifest.theme} (${manifest.template}) · @astra-spec/ui ${manifest.ui} · @astra-spec/sdk ${manifest.sdk} · MySTRA ${manifest.mystra} · content ${manifest.content}`;
  writeFileSync(join(options.out, '_preview.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  return manifest;
}

// --- main -----------------------------------------------------------------------

const started = Date.now();
mkdirSync(work, { recursive: true });
// Before the builds, which write only ignored files.
const theme = describe(root);
const template = packageTemplate();
const plugin = resolvePlugin();
const content = exportSite(template, plugin);
const manifest = finalize({ theme, content, plugin });
console.log(`\n✔ ${manifest.summary}`);
console.log(
  `✔ static site in ${rel(options.out)} after ${Math.round((Date.now() - started) / 1000)} s`,
);
if (options.serve) serve(options.out, options.port);
