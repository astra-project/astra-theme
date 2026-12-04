# astra-theme

Rich [MyST](https://mystmd.org/) web themes for
[ASTRA](https://astra-spec.org/) publications, in two flavors built on
[`myst-theme`](https://github.com/jupyter-book/myst-theme) 1.3.1:

- **article** (`themes/article`): a single scrolling publication;
- **book** (`themes/book`): multi-page, with navigation and search.

Both share one ASTRA overlay (`packages/astra`). Content that does not use
ASTRA renders exactly as in the stock MyST themes.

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

### Pinning a version

Every release is tagged in the published repos (see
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

A pinned build is reproducible and never changes under you. To upgrade, edit
the tag; the new URL is downloaded on the next build.

## What it adds

MySTRA resolves the ASTRA project at build time and embeds a versioned
publication bundle in the MyST output. The theme validates that bundle with
[`@astra-spec/sdk`](https://www.npmjs.com/package/@astra-spec/sdk) and adds:

- inline references, hover previews and record dialogs from
  [`@astra-spec/ui`](https://www.npmjs.com/package/@astra-spec/ui);
- an **ASTRA Inventory** view of the page's analysis, also reachable at
  `#astra-inventory`;
- in-place reading of cited arXiv papers (DOIs `10.48550/arXiv.<id>`) with
  pdf.js, falling back to the DOI link;
- Lightcone styling from
  [`@lightcone-research/brand`](https://www.npmjs.com/package/@lightcone-research/brand).

The theme consumes ASTRA 0.1 reports through MySTRA's
`astra-publication-bundle.v2` transport: a resolved analysis, status report,
active analysis key and universe, and resource tokens keyed by result ID.
The inventory switches universes from the same report. Artifact URLs come only
from MyST-rewritten resource links whose result ID and byte token match that
transport; historical results never fall back to a current worktree path.
Evidence follows the selected universe's SDK bindings, including explicit pins.
Output provenance lists decisions as astra-ui's previews group them, with the
option each selects, and source data from the SDK's dependency walk.

If the bundle is missing or invalid, the plain MyST content still renders.
The former publication v1 transport and pre-0.1 analyses are unsupported.
The SDK is pinned to the published `0.2.0-rc1` release. The UI uses an immutable
review build from [astra-ui #38](https://github.com/astra-project/astra-ui/pull/38)
until its npm release. The brand package retains its exact published version.

## Development

Requires Node.js 20+.

```bash
npm ci
npm test
npm run typecheck
npm run build        # or build:article / build:book
```


**Releasing:** push a `vX.Y.Z` tag. CI builds both themes, publishes them to
the deploy repos above, attaches zips to a GitHub Release and bumps the version
on `main` (see `.github/workflows/publish-theme.yml`).

## License

BSD 3-Clause for the ASTRA overlay and repository configuration; the vendored
MyST app shells remain MIT. See [NOTICE](./NOTICE).
