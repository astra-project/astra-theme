# astra-theme

[MyST](https://mystmd.org/) web themes for [ASTRA](https://astra-spec.org/)
publications, built as a thin layer on
[`myst-theme`](https://github.com/jupyter-book/myst-theme) 2.1.1:

- **article** (`themes/article`): a single scrolling publication;
- **book** (`themes/book`): several pages, with navigation and search.

Both are upstream's themes with one ASTRA package added (`packages/astra`).
Content that does not use ASTRA renders exactly as in the stock MyST themes.

## Usage

Pair the theme with the [MySTRA](https://github.com/astra-project/MySTRA)
plugin, and point `site.template` in `myst.yml` at the theme's zip in a
[release](https://github.com/astra-project/astra-theme/releases), replacing
`vX.Y.Z` with the release's tag:

```yaml
site:
  template: https://github.com/astra-project/astra-theme/releases/download/vX.Y.Z/astra-article-theme.zip
  # or .../releases/download/vX.Y.Z/astra-book-theme.zip
```

The site then builds with that version until you change the tag. MyST
downloads each URL once into `_build/templates/`, so a new tag is fetched on
the next build.

The themes need a mystmd recent enough for myst-theme 2 (tested with 1.15).

### Following the latest release

To take whichever release is newest instead, use the `latest` URL:

```yaml
site:
  template: https://github.com/astra-project/astra-theme/releases/latest/download/astra-article-theme.zip
```

MyST still downloads it only once: run `myst clean --templates` to pick up a
newer release.

### Releases up to `v0.0.16`

These read only MySTRA's former publication v1 transport, so pair MySTRA 0.1
with a later release; with an older one, ASTRA content renders as plain MyST.
Their zips carry the version in the file name
(`astra-article-theme-v0.0.16.zip`), and the `LightconeResearch/astra-article-theme`
and `astra-book-theme` repositories they were also pushed to stay at `v0.0.16`.

### Restyling

The look comes from [`@astra-spec/ui`](https://www.npmjs.com/package/@astra-spec/ui),
whose default palette and typefaces are the
[ASTRA brand](https://www.npmjs.com/package/@astra-spec/brand). The theme maps
MyST's colours onto astra-ui's role tokens, so one set of tokens restyles both
the MyST page and the ASTRA components. Override them in a stylesheet given as
the `style` option, which loads last:

```yaml
site:
  options:
    style: ./astra-overrides.css
```

```css
:root {
  --astra-color-accent: #6b3fa0;
  --astra-font-body: 'Source Serif 4', Georgia, serif;
}
:root.dark {
  --astra-color-accent: #c79be0;
}
```

astra-ui's `TOKENS.md` lists every token.

## What it adds

MySTRA resolves the ASTRA project when MyST builds and embeds the publication
in the page. The theme reads it through `@astra-spec/mystra/publication` and
adds:

- inline references, hover previews and record dialogs from astra-ui;
- placed findings, prior insights and sub-analyses as the card their
  references preview, drawn by astra-ui;
- a placed decision as astra-ui's decision card: its rationale, its options
  with the reason each excluded one was set aside, and the evidence behind
  it, one view at a time;
- under a placed output, which stays MyST's own figure or table, a
  **Provenance** dropdown listing the decisions and source data behind it;
- in an inputs or outputs registry, which stays MyST's own table, each id as
  the reference of its record;
- an **ASTRA Inventory** view of the page's analysis, linked from the document
  outline and reachable at `#astra-inventory`;
- in-place reading of cited arXiv papers (DOIs `10.48550/arXiv.<id>`) with
  pdf.js, falling back to the DOI link;
- the ASTRA mark as the favicon, for a site that sets no `favicon`;
- the MySTRA viewer integration below.

If the publication is missing or invalid, the plain MyST content still renders.

### In the MySTRA viewer

The MySTRA viewer runs `myst start` with two variables and forwards every
request under `MYSTRA_BASE_URL` to the theme server, path unchanged:

| Variable            | Meaning                                                          |
| ------------------- | ---------------------------------------------------------------- |
| `MYSTRA_BASE_URL`   | The public path of the site, absolute, without a trailing slash. |
| `MYSTRA_RELOAD_URL` | A WebSocket path that relays MyST's live-reload events.          |

The same build then serves the site under that path
(`@astra-spec/theme-astra/viewer`), proxies content through its own `_public`
route, reloads through `MYSTRA_RELOAD_URL`, and answers
`${MYSTRA_BASE_URL}/mystra-capabilities` with
`{"protocol": "mystra-viewer.v1", "baseUrl": MYSTRA_BASE_URL}`.

## How the layer is kept thin

- `vendor/myst-theme` holds one commit per imported upstream release, and
  `main` merges it. `astra/upstream.json` records the release and every place
  this repository departs from it: its own paths (`owned`) and the upstream
  files it changes (`modified`). CI fails if the two drift apart
  (`astra/scripts/check-upstream-diff.mjs`).
- The ASTRA code lives in `packages/astra` (`@astra-spec/theme-astra`). Each
  theme only imports it: the stylesheet, renderers and favicon links in
  `app/root.tsx`, the publication provider in its page route, the inventory
  link in its outline, the viewer in `server.ts`, and in
  `app/utils/loaders.server.ts` the ASTRA favicon, served when the site names
  none. `vite.config.ts` makes browser files refer to each other relatively,
  so the viewer can serve them under any path.
- astra-ui draws every ASTRA element. The theme's stylesheet
  (`packages/astra/styles/astra.css`) maps MyST's tokens onto astra-ui's roles
  and places astra-ui in the page; it holds no rule for an astra-ui class, and
  a test fails if one is added. A change to a component in astra-ui therefore
  reaches the theme with the next release of `@astra-spec/ui`.
- Two fixes to the article theme bring it in line with the book theme, and
  are candidates for upstream: it gains the `_public` route, and its server
  fetches `objects.inv`, `myst.xref.json` and `myst.search.json` from the
  content server, without which `myst build --html` fails.
- A third fix to the article theme is a candidate for upstream too. The bar
  that heads a supporting page takes its colours from MyST's tokens, as the
  Binder button in it already does. Upstream gives its **Back to Article** and
  **Download** buttons a light background in both schemes, so their text is
  hard to read in dark mode.

To move to a new myst-theme release:

```bash
node astra/scripts/sync-upstream.mjs myst-to-react@X.Y.Z --merge
bun install && bun run build && bun run test
node astra/scripts/check-upstream-diff.mjs
```

## Development

Requires [Bun](https://bun.sh/) and Node.js 22+.

```bash
bun install
bun run build      # every package and both themes
bun run compile    # type checks
bun run test
```

`bun run theme:article` (or `theme:book`) starts a theme's development server;
run `myst start --headless` in a MyST project beside it for content.

To try a theme as MyST loads it, package its template and point a project at
the result:

```bash
node astra/scripts/package-theme.mjs article   # → .deploy/article
myst start --template /path/to/astra-theme/.deploy/article
```

To see a change inside a real publication, build the demo paper with this
checkout's theme. The Preview workflow does the same for every pull request and
posts the URL (see [packages/astra-preview](./packages/astra-preview/README.md)):

```bash
node packages/astra-preview/build.mjs --serve   # → http://localhost:4310
```

**Releasing:** push a `vX.Y.Z` tag. CI packages both themes and attaches
`astra-article-theme.zip` and `astra-book-theme.zip` to the tag's GitHub release
(see `.github/workflows/publish-theme.yml`).

## License

BSD 3-Clause for the ASTRA package and this repository's own files; the
upstream myst-theme code remains MIT. See [NOTICE](./NOTICE).
