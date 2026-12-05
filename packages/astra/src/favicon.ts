/**
 * The ASTRA mark, the favicon of a site whose `myst.yml` names none. A theme's
 * favicon loader returns it in place of upstream's default, which is MyST's
 * own icon downloaded from mystmd.org on each request.
 *
 * `?inline` makes Vite embed the brand's multi-size `.ico` in the server build
 * as a `data:` URL, so the route serves a real ICO file with nothing to read
 * from disk. A static export needs that: it writes the response as
 * `favicon.ico`, which hosts serve as an ICO whatever its content.
 */
import favicon from '@astra-spec/brand/icons/favicon.ico?inline';

const [header, payload] = favicon.split(',');
if (!header.startsWith('data:') || !header.endsWith(';base64')) {
  throw new Error(`The ASTRA favicon was not inlined as a base64 data URL: ${header}`);
}

export const ASTRA_FAVICON: { contentType: string; buffer: ArrayBuffer } = {
  contentType: header.slice('data:'.length, -';base64'.length),
  buffer: Uint8Array.from(atob(payload), (char) => char.charCodeAt(0)).buffer,
};
