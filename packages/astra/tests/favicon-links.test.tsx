import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { AstraFaviconLinks } from '../src/faviconLinks';

function links(markup: string): Element[] {
  const template = document.createElement('template');
  template.innerHTML = markup;
  return [...template.content.querySelectorAll('link[rel="icon"]')];
}

describe('AstraFaviconLinks', () => {
  it('offers the ASTRA mark as an ICO, then as the SVG that follows light and dark', () => {
    const [ico, svg, ...rest] = links(
      renderToStaticMarkup(<AstraFaviconLinks href="/favicon.ico" />),
    );

    expect(rest).toEqual([]);
    expect(ico.getAttribute('href')).toBe('/favicon.ico');
    // A sized ICO: Chrome would otherwise prefer it to the SVG.
    expect(ico.getAttribute('sizes')).toBe('32x32');
    expect(svg.getAttribute('type')).toBe('image/svg+xml');

    const href = svg.getAttribute('href') ?? '';
    expect(href.startsWith('data:image/svg+xml,')).toBe(true);
    const image = decodeURIComponent(href.slice('data:image/svg+xml,'.length));
    expect(image).toMatch(/^<svg[^>]* xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
    expect(image).toContain('@media (prefers-color-scheme:dark)');
  });

  it('leaves a site that names its own favicon with the one link to it', () => {
    const found = links(
      renderToStaticMarkup(
        <AstraFaviconLinks href="/base/favicon.ico" siteFavicon="/logo-abc.svg" />,
      ),
    );

    expect(found).toHaveLength(1);
    expect(found[0].getAttribute('href')).toBe('/base/favicon.ico');
    expect(found[0].hasAttribute('sizes')).toBe(false);
    expect(found[0].hasAttribute('type')).toBe(false);
  });
});
