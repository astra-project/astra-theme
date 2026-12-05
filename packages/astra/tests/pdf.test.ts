import { describe, expect, it, vi } from 'vitest';

import { createPdfJsLoader, PDFJS_URLS, type PdfJsModule } from '../src/pdf';

function fakeModule(): PdfJsModule {
  return { GlobalWorkerOptions: { workerSrc: '' } } as unknown as PdfJsModule;
}

describe('createPdfJsLoader', () => {
  it('serves the legacy pdf.js and its worker as build assets', () => {
    expect(PDFJS_URLS.module).toMatch(/\/legacy\/build\/pdf\.min\.mjs$/);
    expect(PDFJS_URLS.worker).toMatch(/\/legacy\/build\/pdf\.worker\.min\.mjs$/);
  });

  it('imports the module by URL and points it at the matching worker', async () => {
    const pdfjs = fakeModule();
    const importModule = vi.fn(async () => pdfjs);
    const urls = { module: '/_assets/pdf.min-abc.mjs', worker: '/_assets/pdf.worker.min-def.mjs' };

    const loaded = await createPdfJsLoader(urls, importModule)();

    expect(loaded).toBe(pdfjs);
    expect(importModule).toHaveBeenCalledWith(urls.module);
    expect(pdfjs.GlobalWorkerOptions.workerSrc).toBe(urls.worker);
  });
});
