/**
 * pdf.js for astra-ui's paper viewer.
 *
 * The runtime is never bundled into a page. The `?url` imports make Vite copy
 * pdf.js's module and worker into the client assets and hand back their URLs,
 * which Vite resolves for the build's base. The loader imports the module by URL
 * only when a reader opens a paper, from an effect, so nothing here runs on the
 * server. The legacy build is the one astra-ui validates: it and its worker
 * polyfill the viewer's browser floor together.
 */
import type { PdfJs, PdfJsLoader } from '@astra-spec/ui/lib';
import moduleUrl from 'pdfjs-dist/legacy/build/pdf.min.mjs?url';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';

/** The part of the pdf.js module the loader touches beyond astra-ui's contract. */
export interface PdfJsModule extends PdfJs {
  GlobalWorkerOptions: { workerSrc: string };
}

export type PdfJsImporter = (url: string) => Promise<PdfJsModule>;

export interface PdfJsUrls {
  module: string;
  worker: string;
}

/** Where this build serves pdf.js. */
export const PDFJS_URLS: PdfJsUrls = { module: moduleUrl, worker: workerUrl };

const importByUrl: PdfJsImporter = (url) => import(/* @vite-ignore */ url);

/**
 * A loader for astra-ui's `loadPdfJs`. pdf.js starts one worker per document
 * from `workerSrc` and terminates it with the document; the module itself is
 * imported once per page by the browser's module cache.
 */
export function createPdfJsLoader(
  urls: PdfJsUrls = PDFJS_URLS,
  importModule: PdfJsImporter = importByUrl,
): PdfJsLoader {
  return async () => {
    const pdfjs = await importModule(urls.module);
    pdfjs.GlobalWorkerOptions.workerSrc = urls.worker;
    return pdfjs;
  };
}

/** The loader for this build's own copy of pdf.js. */
export const loadPdfJs: PdfJsLoader = createPdfJsLoader();
