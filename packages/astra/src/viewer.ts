/**
 * MySTRA viewer embedding (protocol `mystra-viewer.v1`).
 *
 * The MySTRA viewer runs `myst start` with `MYSTRA_BASE_URL` (the public path
 * of the site, such as `/user/alice/mystra/1/site`) and `MYSTRA_RELOAD_URL`
 * (an authenticated WebSocket path that relays MyST's reload events), then
 * forwards every request under `MYSTRA_BASE_URL` to the theme server with the
 * path unchanged.
 *
 * A theme is built for `/`. `mystraViewer` moves that build under the prefix
 * when the server starts, so the same build serves both standalone sites and
 * the viewer:
 *
 * - it sets `BASE_URL` to the prefix and `MYST_HIDE_CDN`, so the upstream
 *   loaders link content under the prefix and the `_public` route proxies it
 *   from the content server, which the browser cannot reach;
 * - `rebase` makes the prefix the router basename and moves every manifest
 *   asset URL under it;
 * - `middleware` answers the capability probe and serves the rebased browser
 *   manifest in place of the built one.
 *
 * The client bundle refers to its own files with relative URLs (the themes
 * set Vite's `renderBuiltUrl`), so the files on disk stay as they were built.
 *
 * Call `mystraViewer(process.env)` before the server build is imported: the
 * upstream loaders read `BASE_URL` when their module loads.
 */

export const MYSTRA_VIEWER_PROTOCOL = 'mystra-viewer.v1';

/**
 * JupyterHub percent-encodes user names except `@` and `~`. The prefix is
 * compared with raw request paths, so it must not end with a slash.
 */
const PREFIX = /^\/(?:[\w.~%@-]+\/)*[\w.~%@-]+$/;

/** The fields of a React Router assets manifest that hold asset URLs. */
interface RouteAssets {
  module: string;
  imports?: string[];
  css?: string[];
  clientActionModule?: string;
  clientLoaderModule?: string;
  clientMiddlewareModule?: string;
  hydrateFallbackModule?: string;
}

interface AssetsManifest {
  entry: { module: string; imports: string[] };
  routes: Record<string, RouteAssets | undefined>;
  url: string;
  version: string;
  sri?: Record<string, string> | true;
}

/** The part of a React Router `ServerBuild` that the viewer changes. */
export interface ViewerServerBuild {
  basename?: string;
  publicPath: string;
  assets: AssetsManifest;
}

interface Request {
  method?: string;
  url?: string;
}

interface Response {
  statusCode: number;
  setHeader(name: string, value: string): unknown;
  end(body?: string): unknown;
}

export type ViewerMiddleware = (request: Request, response: Response, next: () => void) => void;

export interface MystraViewer {
  /** The public path of the site, or `''` for a standalone site. */
  prefix: string;
  /** A copy of the build that serves the site under the prefix. */
  rebase<Build extends ViewerServerBuild>(build: Build): Build;
  /** Answers the capability probe and the rebased manifest; passes everything else on. */
  middleware: ViewerMiddleware;
}

const STANDALONE: MystraViewer = {
  prefix: '',
  rebase: (build) => build,
  middleware: (_request, _response, next) => next(),
};

export function mystraViewer(env: Record<string, string | undefined>): MystraViewer {
  const prefix = env.MYSTRA_BASE_URL;
  if (!prefix) return STANDALONE;
  if (!PREFIX.test(prefix) || !env.MYSTRA_RELOAD_URL) {
    throw new Error(
      'MYSTRA_BASE_URL must be an absolute path without a trailing slash, set together with MYSTRA_RELOAD_URL',
    );
  }
  env.BASE_URL = prefix;
  env.MYST_HIDE_CDN = '1';

  const capabilities = JSON.stringify({ protocol: MYSTRA_VIEWER_PROTOCOL, baseUrl: prefix });
  let manifest: { url: string; script: string } | undefined;

  return {
    prefix,
    rebase(build) {
      const assets = rebaseAssets(build.assets, build.publicPath, `${prefix}/`);
      manifest = {
        url: assets.url,
        script: `window.__reactRouterManifest=${JSON.stringify(assets)};`,
      };
      return { ...build, basename: `${prefix}/`, publicPath: `${prefix}/`, assets };
    },
    middleware(request, response, next) {
      if (request.method !== 'GET' && request.method !== 'HEAD') return next();
      const path = request.url?.split('?')[0];
      if (path === `${prefix}/mystra-capabilities`) {
        send(request, response, 'application/json', 'no-store', capabilities);
      } else if (manifest && path === manifest.url) {
        // The URL carries the build version and the prefix, like the built file's.
        send(request, response, 'text/javascript', IMMUTABLE, manifest.script);
      } else {
        next();
      }
    },
  };
}

const IMMUTABLE = 'public, max-age=31536000, immutable';

function send(
  request: Request,
  response: Response,
  type: string,
  cacheControl: string,
  body: string,
) {
  response.statusCode = 200;
  response.setHeader('Content-Type', `${type}; charset=utf-8`);
  response.setHeader('Cache-Control', cacheControl);
  response.end(request.method === 'HEAD' ? undefined : body);
}

/** Moves every asset URL of a manifest from one public path to another. */
export function rebaseAssets(assets: AssetsManifest, from: string, to: string): AssetsManifest {
  const url = (value: string) => (value.startsWith(from) ? to + value.slice(from.length) : value);
  const optional = (value: string | undefined) => (value === undefined ? value : url(value));
  const list = (values: string[] | undefined) => values?.map(url);
  const routes: AssetsManifest['routes'] = {};
  for (const [id, route] of Object.entries(assets.routes)) {
    routes[id] = route && {
      ...route,
      module: url(route.module),
      imports: list(route.imports),
      css: list(route.css),
      clientActionModule: optional(route.clientActionModule),
      clientLoaderModule: optional(route.clientLoaderModule),
      clientMiddlewareModule: optional(route.clientMiddlewareModule),
      hydrateFallbackModule: optional(route.hydrateFallbackModule),
    };
  }
  const sri =
    assets.sri && assets.sri !== true
      ? Object.fromEntries(Object.entries(assets.sri).map(([key, hash]) => [url(key), hash]))
      : assets.sri;
  return {
    ...assets,
    entry: {
      ...assets.entry,
      module: url(assets.entry.module),
      imports: assets.entry.imports.map(url),
    },
    routes,
    url: url(assets.url),
    sri,
  };
}
