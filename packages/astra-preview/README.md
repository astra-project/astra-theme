# Preview

Renders the demo paper with **this checkout's** theme and exports it as a static
site. CI runs it for every pull request and posts the URL, so a change can be
reviewed inside a real [MyST](https://mystmd.org/) publication.

```text
themes/article + packages/astra ──astra/scripts/package-theme.mjs──▶ template
                                                                        │ site.template
myst_proto (astra.yaml + index.md) ──myst build --html──▶ dist/  (static site)
        with the MySTRA plugin of @astra-spec/mystra
```

The theme bundles `@astra-spec/ui` into its template's builds, so the preview
shows the UI, SDK and MySTRA releases that `packages/astra` depends on. The
MySTRA plugin is the bundle `@astra-spec/mystra` ships: the plugin that writes
the publication and the module that reads it are always one release. To preview
another build of any of them, change the dependency in
`packages/astra/package.json`.

## Local use

Run `bun install` once, then from the repository root:

```bash
node packages/astra-preview/build.mjs --serve   # build, then serve on :4310
node packages/astra-preview/build.mjs           # build only, into packages/astra-preview/dist
node packages/astra-preview/build.mjs --content ../myst_proto --mystra ../MySTRA/dist/mystra.mjs --serve
```

- `--content` takes a local MyST project or a git ref of the repository in
  `refs.json`. A local checkout is copied into the cache directory and never
  modified. It is snapshotted on top of its HEAD, so working-tree edits are
  included and the history that pinned analyses and provenance need stays
  readable.
- `--mystra` takes a MySTRA bundle file or an https URL, instead of the
  installed one.
- `--out`, `--cache`, `--base-url`, `--port`, `--keep-artifacts` and `--serve`
  are described at the top of `build.mjs`.

The template is built in place, as `astra/scripts/package-theme.mjs` does. The
content and MyST's cache live in `.cache/` and survive between runs, so a
second build takes about a minute, most of it the theme's builds.

## Pinned refs

`refs.json` fixes what the preview is built with:

| Field                | Meaning                                                  |
| -------------------- | -------------------------------------------------------- |
| `template`           | the theme to package, `article` or `book`                |
| `content.repository` | the MyST project: its `astra.yaml`, pages and `results/` |
| `content.ref`        | the commit of that project to render                     |

Bump the ref in a normal pull request; the preview for that pull request shows
the effect.

## What the export contains

`dist/` is `_build/html` from `myst build --html` plus:

- `robots.txt` disallowing everything and a `vercel.json` sending
  `X-Robots-Tag: noindex`, so previews are never indexed as a copy of the real
  publication;
- `trailingSlash: false` in `vercel.json`, because MyST links to `/page` and
  writes `page/index.html`; the local server in `serve.mjs` resolves paths the
  same way;
- `_preview.json`, a manifest naming the theme commit, the UI, SDK and MySTRA
  releases and the content that were built;
- no binary science artifacts (`.npy`, `.h5`, `.fits`, ...): MyST copies every
  bound artifact, but the browser only loads images and tables.
  `--keep-artifacts` keeps them, at the cost of download links in artifact
  cards.

## Screenshots

`screenshot.mjs` captures every page of `dist/` in light and dark mode at 1280,
960 and 640 px, plus the hover preview and the record dialog each reference
kind opens, into `screenshots/paper/`:

```bash
cd packages/astra-preview
bunx playwright install chromium   # once
node screenshot.mjs
node --test check-rendering.test.mjs
```

Every capture runs `check-rendering.mjs`: visible glyphs must resolve the ASTRA
colour token of their kind and use it, and the preview card must keep the frame
and the inset astra-ui gives it, which catches a border the page's reset removed
and padding a host wrapper added. A failed check fails the job before anything
is deployed.

## CI and Vercel

`.github/workflows/preview.yml` builds on every pull request, then runs
`vercel deploy` from the static directory and posts the preview URL in a sticky
comment. Without the secrets below, and for pull requests from forks, the job
still builds and uploads `dist/` as a workflow artifact. The screenshots are
always uploaded as an artifact.

One-time setup:

1. Create a Vercel project in the team. No framework, build command or root
   directory is needed: the CLI uploads the finished static site.
2. Decide who may open previews. New projects protect preview deployments with
   Vercel Authentication by default; turn it off under _Settings → Deployment
   Protection_ if reviewers without a Vercel account should follow the links.
3. Create a token under _Account Settings → Tokens_ scoped to the team, and
   read the ids from the project settings (or run `vercel link` once and copy
   `.vercel/project.json`).
4. Add `VERCEL_TOKEN`, `VERCEL_ORG_ID` and `VERCEL_PROJECT_ID` as GitHub
   secrets.
