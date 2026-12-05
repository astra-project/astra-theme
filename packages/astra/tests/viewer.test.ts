// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { MYSTRA_VIEWER_PROTOCOL, mystraViewer } from '../src/viewer';

const PREFIX = '/user/alice%40lab/mystra/1/site';

function builtSite() {
  // The shape React Router writes for a site built with base `/`.
  return Object.freeze({
    basename: '/',
    publicPath: '/',
    entry: { module: { default: () => null } },
    routeDiscovery: { mode: 'lazy', manifestPath: '/__manifest' },
    assets: {
      entry: { module: '/_assets/entry.client-A.js', imports: ['/_assets/jsx-runtime-B.js'] },
      routes: {
        root: {
          id: 'root',
          path: '',
          module: '/_assets/root-C.js',
          imports: ['/_assets/jsx-runtime-B.js'],
          css: ['/_assets/root-D.css'],
          clientLoaderModule: undefined,
        },
        'routes/$slug': {
          id: 'routes/$slug',
          parentId: 'root',
          path: ':slug',
          module: '/_assets/_slug-E.js',
          imports: [],
          css: [],
          hydrateFallbackModule: '/_assets/_slug-fallback-F.js',
        },
      },
      url: '/_assets/manifest-1234.js',
      version: '1234',
      sri: { '/_assets/root-C.js': 'sha384-root' },
    },
  });
}

function viewerEnv(overrides: Record<string, string | undefined> = {}) {
  return {
    BASE_URL: '/ignored',
    MYSTRA_BASE_URL: PREFIX,
    MYSTRA_RELOAD_URL: '/user/alice%40lab/mystra/1/socket',
    ...overrides,
  } as Record<string, string | undefined>;
}

function request(url: string, method = 'GET') {
  const response = {
    statusCode: 0,
    headers: {} as Record<string, string>,
    body: undefined as string | undefined,
  };
  const res = {
    get statusCode() {
      return response.statusCode;
    },
    set statusCode(value: number) {
      response.statusCode = value;
    },
    setHeader: (name: string, value: string) => {
      response.headers[name.toLowerCase()] = value;
    },
    end: (body?: string) => {
      response.body = body;
    },
  };
  return { req: { method, url }, res, response };
}

describe('mystraViewer', () => {
  it('leaves a standalone site as it was built', () => {
    const env: Record<string, string | undefined> = { BASE_URL: '/docs' };
    const viewer = mystraViewer(env);
    const build = builtSite();
    expect(viewer.prefix).toBe('');
    expect(viewer.rebase(build)).toBe(build);
    expect(env).toEqual({ BASE_URL: '/docs' });
    const next = vi.fn();
    const { req, res, response } = request(`${PREFIX}/mystra-capabilities`);
    viewer.middleware(req, res, next);
    expect(next).toHaveBeenCalledOnce();
    expect(response.statusCode).toBe(0);
  });

  it('points the upstream loaders at the prefix and hides the content server', () => {
    const env = viewerEnv();
    mystraViewer(env);
    expect(env.BASE_URL).toBe(PREFIX);
    expect(env.MYST_HIDE_CDN).toBe('1');
  });

  it.each([
    ['a relative path', { MYSTRA_BASE_URL: 'user/site' }],
    ['a trailing slash', { MYSTRA_BASE_URL: '/user/site/' }],
    ['the root', { MYSTRA_BASE_URL: '/' }],
    ['a regex character', { MYSTRA_BASE_URL: '/user/(site)' }],
    ['no reload path', { MYSTRA_RELOAD_URL: undefined }],
  ])('refuses %s', (_case, overrides) => {
    const env = viewerEnv(overrides);
    expect(() => mystraViewer(env)).toThrow(/MYSTRA_BASE_URL must be an absolute path/);
    expect(env.BASE_URL).toBe('/ignored');
  });

  it('serves the build under the prefix', () => {
    const build = builtSite();
    const rebased = mystraViewer(viewerEnv()).rebase(build);
    expect(rebased).not.toBe(build);
    expect(rebased.basename).toBe(`${PREFIX}/`);
    expect(rebased.publicPath).toBe(`${PREFIX}/`);
    // Everything else, including the server entry and route discovery, is the build's own.
    expect(rebased.entry).toBe(build.entry);
    expect(rebased.routeDiscovery).toBe(build.routeDiscovery);
    expect(rebased.assets).toEqual({
      entry: {
        module: `${PREFIX}/_assets/entry.client-A.js`,
        imports: [`${PREFIX}/_assets/jsx-runtime-B.js`],
      },
      routes: {
        root: {
          id: 'root',
          path: '',
          module: `${PREFIX}/_assets/root-C.js`,
          imports: [`${PREFIX}/_assets/jsx-runtime-B.js`],
          css: [`${PREFIX}/_assets/root-D.css`],
        },
        'routes/$slug': {
          id: 'routes/$slug',
          parentId: 'root',
          path: ':slug',
          module: `${PREFIX}/_assets/_slug-E.js`,
          imports: [],
          css: [],
          hydrateFallbackModule: `${PREFIX}/_assets/_slug-fallback-F.js`,
        },
      },
      url: `${PREFIX}/_assets/manifest-1234.js`,
      version: '1234',
      sri: { [`${PREFIX}/_assets/root-C.js`]: 'sha384-root' },
    });
    // The build itself is untouched.
    expect(build.assets.entry.module).toBe('/_assets/entry.client-A.js');
  });

  it('answers the capability probe', () => {
    const viewer = mystraViewer(viewerEnv());
    const { req, res, response } = request(`${PREFIX}/mystra-capabilities?probe=1`);
    const next = vi.fn();
    viewer.middleware(req, res, next);
    expect(next).not.toHaveBeenCalled();
    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toMatch(/^application\/json/);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(JSON.parse(response.body!)).toEqual({
      protocol: MYSTRA_VIEWER_PROTOCOL,
      baseUrl: PREFIX,
    });
  });

  it('serves the rebased browser manifest in place of the built one', () => {
    const viewer = mystraViewer(viewerEnv());
    const rebased = viewer.rebase(builtSite());
    const { req, res, response } = request(rebased.assets.url);
    viewer.middleware(req, res, vi.fn());
    expect(response.headers['content-type']).toMatch(/^text\/javascript/);
    const window: { __reactRouterManifest?: unknown } = {};
    new Function('window', response.body!)(window);
    expect(window.__reactRouterManifest).toEqual(JSON.parse(JSON.stringify(rebased.assets)));

    const head = request(rebased.assets.url, 'HEAD');
    viewer.middleware(head.req, head.res, vi.fn());
    expect(head.response.statusCode).toBe(200);
    expect(head.response.body).toBeUndefined();
  });

  it('passes every other request on', () => {
    const viewer = mystraViewer(viewerEnv());
    viewer.rebase(builtSite());
    for (const [url, method] of [
      [`${PREFIX}/`, 'GET'],
      [`${PREFIX}/_assets/root-C.js`, 'GET'],
      ['/mystra-capabilities', 'GET'],
      [`${PREFIX}/mystra-capabilities`, 'POST'],
    ]) {
      const next = vi.fn();
      const { req, res, response } = request(url, method);
      viewer.middleware(req, res, next);
      expect(next).toHaveBeenCalledOnce();
      expect(response.statusCode).toBe(0);
    }
  });
});
