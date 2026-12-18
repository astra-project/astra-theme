import * as React from 'react';
import {
  ArtifactPreview,
  type ArtifactPreviewProps,
} from '@astra-spec/ui/components';
import {
  tablePreviewFromDelimited,
  tablePreviewFromRows,
  type ArtifactPreviewData,
  type TablePreviewData,
} from '@astra-spec/ui/lib';

/**
 * The rows of a table result. MyST serves the result's bytes at the URL the
 * publication gives for it; a preview reads them when it is first shown, and
 * astra-ui draws the rows.
 */

/**
 * A delimited file is read from its start, and no further than this: a preview
 * shows its first rows. A file read to its end also gives its count of rows.
 */
const SAMPLE_BYTES = 1024 * 1024;
/** JSON parses only whole, so a larger file has no preview. */
const WHOLE_BYTES = 4 * 1024 * 1024;

const DELIMITERS: Readonly<Record<string, string>> = { csv: ',', tsv: '\t' };

/** Whether a table in this format can be previewed: the formats MySTRA reads as tables, and TSV. */
export function canPreviewTable(format: string): boolean {
  const lower = format.toLowerCase();
  return lower in DELIMITERS || lower === 'json';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * A table from the JSON shapes MySTRA sets as one: a list of records, an
 * object of records (its keys become the first column), or a flat object
 * (a key and a value to a row).
 */
export function tablePreviewFromJson(
  data: unknown,
): TablePreviewData | undefined {
  if (Array.isArray(data)) {
    return data.every(isRecord) ? tablePreviewFromRows(data) : undefined;
  }
  if (!isRecord(data)) return undefined;
  const entries = Object.entries(data);
  return tablePreviewFromRows(
    entries.some(([, value]) => isRecord(value))
      ? entries.map(([key, value]) => ({
          '': key,
          ...(isRecord(value) ? value : {}),
        }))
      : entries.map(([key, value]) => ({ Key: key, Value: value })),
  );
}

/** The start of a response as text, read no further than `limit` bytes. */
async function readText(
  response: Response,
  limit: number,
): Promise<{ text: string; truncated: boolean }> {
  const reader = response.body?.getReader();
  if (!reader) {
    const text = await response.text();
    return { text: text.slice(0, limit), truncated: text.length > limit };
  }
  const decoder = new TextDecoder();
  let text = '';
  let bytes = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return { text: text + decoder.decode(), truncated: false };
    bytes += value.byteLength;
    text += decoder.decode(value, { stream: true });
    if (bytes >= limit) {
      await reader.cancel();
      return { text, truncated: true };
    }
  }
}

async function readTablePreview(
  url: string,
  format: string,
): Promise<TablePreviewData> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  const delimiter = DELIMITERS[format.toLowerCase()];
  if (delimiter) {
    const { text, truncated } = await readText(response, SAMPLE_BYTES);
    return tablePreviewFromDelimited(text, {
      delimiter,
      sourceTruncated: truncated,
    });
  }
  const { text, truncated } = await readText(response, WHOLE_BYTES);
  const preview = truncated
    ? undefined
    : tablePreviewFromJson(JSON.parse(text));
  if (!preview) throw new Error(`${url}: not a table`);
  return preview;
}

/** A URL names the bytes of one result of one build, so its rows are read once for the page. */
const previews = new Map<string, Promise<TablePreviewData>>();

/** The rows of the table at a URL. A read that fails is not kept, so the next one asks again. */
export function loadTablePreview(
  url: string,
  format: string,
): Promise<TablePreviewData> {
  let preview = previews.get(url);
  if (!preview) {
    preview = readTablePreview(url, format);
    previews.set(url, preview);
    preview.catch(() => previews.delete(url));
  }
  return preview;
}

const LOADING: ArtifactPreviewData = { kind: 'loading' };
const UNAVAILABLE: ArtifactPreviewData = {
  kind: 'unavailable',
  reason: 'Table preview unavailable',
};

/** What astra-ui shows for the table at a URL: loading, then its rows, or that it has none. */
export function useTablePreview(
  url: string,
  format: string,
): ArtifactPreviewData {
  const [loaded, setLoaded] = React.useState<{
    url: string;
    preview: ArtifactPreviewData;
  }>();
  React.useEffect(() => {
    let current = true;
    const show = (preview: ArtifactPreviewData) => {
      if (current) setLoaded({ url, preview });
    };
    loadTablePreview(url, format).then(show, () => show(UNAVAILABLE));
    return () => {
      current = false;
    };
  }, [url, format]);
  return loaded?.url === url ? loaded.preview : LOADING;
}

/** A table result, as a card or at full size, with the rows read from its URL. */
export function AstraTableArtifact({
  url,
  ...props
}: Pick<ArtifactPreviewProps, 'output' | 'result' | 'status' | 'compact'> & {
  url: string;
}) {
  const preview = useTablePreview(url, props.output.format);
  return <ArtifactPreview {...props} preview={preview} />;
}
