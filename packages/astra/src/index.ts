/**
 * @astra-spec/theme-astra: the ASTRA layer for the MyST article and book themes.
 *
 * A theme merges `ASTRA_RENDERERS` in `app/root.tsx`, imports `styles/astra.css`
 * after its own stylesheet, wraps each page in `AstraPublicationProvider` and
 * shows `AstraInventoryLink` in its document outline. astra-ui declares its
 * tokens on the page root and follows MyST's `dark` class, so nothing here
 * manages the colour scheme.
 */
export { ASTRA_RENDERERS } from './renderers';
export {
  AstraPublicationProvider,
  AstraInventoryButton,
  useAstraPublication,
} from './publication/AstraPublicationProvider';
export type { AstraPublication } from './publication/AstraPublicationProvider';
export { AstraInventoryLink } from './outline';
export { PreviewReload } from './viewerTransport';
