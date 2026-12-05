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
plugin in `myst.yml`:

```yaml
site:
  template: https://github.com/LightconeResearch/astra-article-theme.git
  # or https://github.com/LightconeResearch/astra-book-theme.git
```

Keep the `.git` suffix: MyST reads any other non-zip URL as a template-index
link. This form tracks the latest release, but MyST downloads the template once
into `_build/templates/` and reuses it; run `myst clean --templates` to pick up
a newer release.

The themes need a mystmd recent enough for myst-theme 2 (tested with 1.15).

### Pinning a version

Every release is tagged in the published repositories (see
[the article tags](https://github.com/LightconeResearch/astra-article-theme/tags)
or [the book tags](https://github.com/LightconeResearch/astra-book-theme/tags)).
To stay on one, point `site.template` at that tag's zip archive, replacing
`vX.Y.Z` with the tag:

```yaml
site:
  template: https://github.com/LightconeResearch/astra-article-theme/archive/refs/tags/vX.Y.Z.zip
```

Releases up to `v0.0.16` read only MySTRA's former publication v1 transport,
so pair MySTRA 0.1 with a later tag. With an older tag, ASTRA content renders as
plain MyST.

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
- an **ASTRA Inventory** view of the page's analysis, linked from the document
  outline and reachable at `#astra-inventory`;
- in-place reading of cited arXiv papers (DOIs `10.48550/arXiv.<id>`) with
  pdf.js, falling back to the DOI link;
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
  theme only imports it: the stylesheet and renderers in `app/root.tsx`, the
  publication provider in its page route, the inventory link in its outline,
  and the viewer in `server.ts`. `vite.config.ts` makes browser files refer to
  each other relatively, so the viewer can serve them under any path.
- Two fixes to the article theme bring it in line with the book theme, and
  are candidates for upstream: it gains the `_public` route, and its server
  fetches `objects.inv`, `myst.xref.json` and `myst.search.json` from the
  content server, without which `myst build --html` fails.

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

**Releasing:** push a `vX.Y.Z` tag. CI packages both themes, pushes them to the
deploy repositories above and attaches zips to a GitHub release (see
`.github/workflows/publish-theme.yml`).

## License

BSD 3-Clause for the ASTRA package and this repository's own files; the
upstream myst-theme code remains MIT. See [NOTICE](./NOTICE).
