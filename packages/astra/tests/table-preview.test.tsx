import * as React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import type { Output } from '@astra-spec/sdk/reports';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createAstraArtifactRenderer } from '../src/publication/AstraPublicationProvider';
import { loadTablePreview, tablePreviewFromJson } from '../src/tablePreview';
import { makePublication } from './helpers/publication';

const RESULT = 'shear_plot#default';

/** A publication whose second output is a table, served at `url`. */
function tablePublication(url: string, format = 'csv') {
  const publication = makePublication();
  const output = {
    ...publication.document.analyses[0]!.outputs[1]!,
    type: 'table',
    format,
  } as Output;
  return {
    output,
    publication: { ...publication, artifactUrls: new Map([[RESULT, url]]) },
  };
}

function renderTable(url: string, compact: boolean, format = 'csv') {
  const { output, publication } = tablePublication(url, format);
  const renderArtifact = createAstraArtifactRenderer(publication);
  return render(
    <>
      {renderArtifact(output, {
        compact,
        result: publication.index.resultById.get(RESULT),
        status: publication.status.statuses[RESULT],
      })}
    </>,
  );
}

/** Serve each URL its text, and count the reads. */
function serve(files: Record<string, string>) {
  const fetched = vi.fn(async (url: string) =>
    url in files
      ? new Response(files[url])
      : new Response('Not found', { status: 404 }),
  );
  vi.stubGlobal('fetch', fetched);
  return fetched;
}

const csv = (rows: number) =>
  ['x,y,flux,z_ref,compact,d_min,d_max']
    .concat(
      Array.from(
        { length: rows },
        (_, row) => `${row},${row * 2},1.5,7.1,0.2,52,65`,
      ),
    )
    .join('\n') + '\n';

const cells = (container: HTMLElement, selector: string) =>
  [...container.querySelectorAll(selector)].map((cell) => cell.textContent);

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('table previews', () => {
  it('shows the rows of a table result in its detail view', async () => {
    serve({ '/myst-assets/detections.csv': csv(3) });
    const { container } = renderTable('/myst-assets/detections.csv', false);

    expect(
      container.querySelector('[data-slot="artifact-preview"]'),
    ).toHaveTextContent('Loading preview…');
    await waitFor(() =>
      expect(container.querySelector('table')).toBeInTheDocument(),
    );
    expect(cells(container, 'th')).toEqual([
      'x',
      'y',
      'flux',
      'z_ref',
      'compact',
      'd_min',
      'd_max',
    ]);
    expect(container.querySelectorAll('tbody tr')).toHaveLength(3);
    expect(cells(container, 'tbody tr:nth-child(2) td')).toEqual([
      '1',
      '2',
      '1.5',
      '7.1',
      '0.2',
      '52',
      '65',
    ]);
    // The whole table is shown, so nothing says that some of it is not.
    expect(container.querySelector('p')).toBeNull();
  });

  it('says how much of a long table it shows', async () => {
    serve({ '/myst-assets/exposures.csv': csv(1109) });
    const { container } = renderTable('/myst-assets/exposures.csv', false);

    expect(
      await screen.findByText(/Showing 30 of 1109 rows and 7 of 7 columns\./),
    ).toBeInTheDocument();
    expect(container.querySelectorAll('tbody tr')).toHaveLength(30);
  });

  it('shows the first rows in a card', async () => {
    serve({ '/myst-assets/card.csv': csv(12) });
    const { container } = renderTable('/myst-assets/card.csv', true);

    await waitFor(() =>
      expect(container.querySelector('table')).toBeInTheDocument(),
    );
    expect(
      container.querySelector('[data-slot="artifact-preview"]'),
    ).toHaveAttribute('data-compact');
    expect(cells(container, 'th')).toEqual([
      'x',
      'y',
      'flux',
      'z_ref',
      'compact',
    ]);
    expect(container.querySelectorAll('tbody tr')).toHaveLength(4);
  });

  it('reads a table once for its card and its detail view', async () => {
    const fetched = serve({ '/myst-assets/once.csv': csv(3) });
    const card = renderTable('/myst-assets/once.csv', true);
    const detail = renderTable('/myst-assets/once.csv', false);

    await waitFor(() => {
      expect(card.container.querySelector('table')).toBeInTheDocument();
      expect(detail.container.querySelector('table')).toBeInTheDocument();
    });
    expect(fetched).toHaveBeenCalledTimes(1);
  });

  it('reads tab-separated and JSON tables', async () => {
    serve({
      '/myst-assets/table.tsv': 'name\tvalue\nSemi-major axis\t62.638\n',
      '/myst-assets/table.json': JSON.stringify([
        { name: 'Semi-major axis', value: 62.638 },
        { name: 'Eccentricity', value: 0.451, note: null },
      ]),
    });

    const tsv = renderTable('/myst-assets/table.tsv', false, 'tsv');
    await waitFor(() =>
      expect(cells(tsv.container, 'td')).toEqual(['Semi-major axis', '62.638']),
    );
    const json = renderTable('/myst-assets/table.json', false, 'json');
    await waitFor(() =>
      expect(cells(json.container, 'th')).toEqual(['name', 'value', 'note']),
    );
    expect(cells(json.container, 'tbody tr:nth-child(2) td')).toEqual([
      'Eccentricity',
      '0.451',
      '—',
    ]);
  });

  it('says so when the table cannot be read, and asks again the next time', async () => {
    const fetched = serve({});
    const first = renderTable('/myst-assets/gone.csv', false);
    await waitFor(() =>
      expect(
        first.container.querySelector('[data-slot="artifact-preview"]'),
      ).toHaveTextContent('Table preview unavailable'),
    );
    first.unmount();

    const second = renderTable('/myst-assets/gone.csv', false);
    await waitFor(() =>
      expect(
        second.container.querySelector('[data-slot="artifact-preview"]'),
      ).toHaveTextContent('Table preview unavailable'),
    );
    expect(fetched).toHaveBeenCalledTimes(2);
  });

  it('has no preview for JSON that is not a table', async () => {
    serve({ '/myst-assets/scalar.json': '42' });
    const { container } = renderTable(
      '/myst-assets/scalar.json',
      false,
      'json',
    );
    await waitFor(() =>
      expect(
        container.querySelector('[data-slot="artifact-preview"]'),
      ).toHaveTextContent('Table preview unavailable'),
    );
  });

  it('leaves a format it cannot read, and a table with no file, as they were', () => {
    const fetched = serve({});
    const parquet = renderTable('/myst-assets/table.parquet', false, 'parquet');
    expect(
      parquet.container.querySelector('[data-slot="artifact-preview"]'),
    ).toHaveTextContent('This output has no valid provenance record.');
    expect(
      renderTable('/myst-assets/table.parquet', true, 'parquet').container,
    ).toBeEmptyDOMElement();

    const { output, publication } = tablePublication('/myst-assets/none.csv');
    const renderArtifact = createAstraArtifactRenderer({
      ...publication,
      artifactUrls: new Map(),
    });
    expect(renderArtifact(output, { compact: true })).toBeNull();
    expect(fetched).not.toHaveBeenCalled();
  });

  it('stops reading a long delimited file, and gives its first rows', async () => {
    const chunk = new TextEncoder().encode(csv(4000).slice(0, 64 * 1024));
    let sent = 0;
    let cancelled = false;
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            new ReadableStream<Uint8Array>({
              // A file with no end: only a reader that stops gets out.
              pull(controller) {
                sent += 1;
                controller.enqueue(chunk);
              },
              cancel() {
                cancelled = true;
              },
            }),
          ),
      ),
    );

    const preview = await loadTablePreview('/myst-assets/endless.csv', 'csv');
    expect(cancelled).toBe(true);
    // 1 MiB of 64 KiB chunks, and what the stream had queued ahead.
    expect(sent).toBeLessThan(20);
    expect(preview.rows).toHaveLength(30);
    expect(preview.totalRows).toBeUndefined();
    expect(preview.truncated).toBe(true);
  });
});

describe('tablePreviewFromJson', () => {
  it('reads the shapes MySTRA sets as a table', () => {
    expect(tablePreviewFromJson([{ a: 1 }, { a: 2, b: 'x' }])).toMatchObject({
      headers: ['a', 'b'],
      rows: [
        [1, null],
        [2, 'x'],
      ],
      totalRows: 2,
    });
    expect(
      tablePreviewFromJson({ g: { n: 3, mean: 4.0 }, r: { n: 7, mean: 3.48 } }),
    ).toMatchObject({
      headers: ['', 'n', 'mean'],
      rows: [
        ['g', 3, 4.0],
        ['r', 7, 3.48],
      ],
    });
    expect(tablePreviewFromJson({ a: 62.638, e: 0.451 })).toMatchObject({
      headers: ['Key', 'Value'],
      rows: [
        ['a', 62.638],
        ['e', 0.451],
      ],
    });
  });

  it('reads nothing else as one', () => {
    expect(tablePreviewFromJson(42)).toBeUndefined();
    expect(tablePreviewFromJson('table')).toBeUndefined();
    expect(tablePreviewFromJson(null)).toBeUndefined();
    expect(tablePreviewFromJson([1, 2, 3])).toBeUndefined();
  });
});
