import type { LinksFunction, LoaderFunction } from 'react-router';
import '~/styles/app.css';
import 'thebe-core/dist/lib/thebe-core.css';
import '@astra-spec/theme-astra/styles/astra.css';
import { getConfig } from '~/utils/loaders.server';
import { type SiteLoader } from '@myst-theme/common';
import { normalizeBaseURL } from '@myst-theme/common';
import {
  Document,
  responseNoSite,
  ContentReload,
  SkipTo,
  renderers as defaultRenderers,
} from '@myst-theme/site';
export { AppErrorBoundary as ErrorBoundary } from '@myst-theme/site';
import { Outlet, useLoaderData } from 'react-router';
import type { NodeRenderers } from '@myst-theme/providers';
import { mergeRenderers } from '@myst-theme/providers';
import { JUPYTER_RENDERERS } from '@myst-theme/jupyter';
import { ANY_RENDERERS } from '@myst-theme/anywidget';
import { ASTRA_RENDERERS, AstraFaviconLinks, PreviewReload } from '@astra-spec/theme-astra';

const RENDERERS: NodeRenderers = mergeRenderers([
  defaultRenderers,
  JUPYTER_RENDERERS,
  ANY_RENDERERS,
  ASTRA_RENDERERS,
]);

export const links: LinksFunction = () => {
  return [
    {
      rel: 'stylesheet',
      href: 'https://cdn.jsdelivr.net/npm/jupyter-matplotlib@0.11.3/css/mpl_widget.css',
    },
    {
      rel: 'stylesheet',
      href: 'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/4.7.0/css/font-awesome.css',
    },
  ];
};

export const loader: LoaderFunction = async ({}): Promise<SiteLoader> => {
  const baseURL = normalizeBaseURL(process.env.BASE_URL ?? '');
  const config = await getConfig().catch(() => null);
  if (!config) throw responseNoSite();
  const data = {
    config,
    CONTENT_CDN_PORT: process.env.CONTENT_CDN_PORT ?? 3100,
    STATIC_BUILD: !!import.meta.env.VITE_BUILD_HTML,
    BASE_URL: baseURL,
    MYSTRA_RELOAD_URL: process.env.MYSTRA_RELOAD_URL,
  };
  return data;
};

export default function App() {
  const { config, CONTENT_CDN_PORT, STATIC_BUILD, BASE_URL, MYSTRA_RELOAD_URL } = useLoaderData<
    SiteLoader & { MYSTRA_RELOAD_URL?: string }
  >();
  return (
    <Document
      config={config}
      scripts={
        STATIC_BUILD ? undefined : MYSTRA_RELOAD_URL ? (
          <PreviewReload url={MYSTRA_RELOAD_URL} />
        ) : (
          <ContentReload port={CONTENT_CDN_PORT} />
        )
      }
      staticBuild={STATIC_BUILD}
      baseurl={BASE_URL}
      top={0}
      renderers={RENDERERS}
      head={
        <>
          <AstraFaviconLinks
            href={`${BASE_URL || ''}/favicon.ico`}
            siteFavicon={config?.options?.favicon}
          />
          <link rel="stylesheet" href={`${BASE_URL || ''}/myst-theme.css`} />
        </>
      }
    >
      <SkipTo targets={[{ id: 'skip-to-article', title: 'Skip to article content' }]} />
      <Outlet />
    </Document>
  );
}
