import favicon from '@astra-spec/brand/icons/favicon.svg?raw';

/**
 * The brand's SVG favicon as a `data:` URL, so it needs no route and no asset
 * path. The SVG carries its own dark-scheme colours, which the browser picks
 * from the colour scheme of its own interface, where the icon is shown.
 */
const ASTRA_FAVICON_SVG = `data:image/svg+xml,${encodeURIComponent(favicon)}`;

export interface AstraFaviconLinksProps {
  /** Where the theme serves `favicon.ico`. */
  href: string;
  /** The site's own `favicon` option, which replaces the ASTRA mark. */
  siteFavicon?: string;
}

/**
 * The favicon links of a theme's `<head>`. A site that names a favicon keeps
 * the one link to it. Otherwise the ASTRA mark is offered twice: as an ICO for
 * browsers without SVG favicons, and as the SVG that follows light and dark.
 * The ICO states a size because Chrome otherwise prefers it to the SVG.
 */
export function AstraFaviconLinks({ href, siteFavicon }: AstraFaviconLinksProps) {
  if (siteFavicon) return <link rel="icon" href={href} />;
  return (
    <>
      <link rel="icon" href={href} sizes="32x32" />
      <link rel="icon" type="image/svg+xml" href={ASTRA_FAVICON_SVG} />
    </>
  );
}
