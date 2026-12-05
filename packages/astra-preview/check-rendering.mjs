// Check the actual page being screenshotted. Resolving the semantic token where
// the glyph is drawn also catches portals that lose the page's tokens.
export async function checkRendering(page) {
  const failures = await page.evaluate(() => {
    const failures = [...document.querySelectorAll('.astra-kind-glyph')].flatMap((glyph) => {
      if (!glyph.getClientRects().length) return [];
      const kind = glyph.getAttribute('data-kind');
      const token = kind === 'prior_insight' || kind === 'paper' ? 'insight' : kind;
      if (!getComputedStyle(glyph).getPropertyValue(`--astra-color-kind-${token}`).trim()) {
        return [`Missing ASTRA colour token for ${kind}`];
      }
      const probe = document.createElement('span');
      probe.style.color = `var(--astra-color-kind-${token})`;
      glyph.append(probe);
      const expected = getComputedStyle(probe).color;
      probe.remove();
      const actual = getComputedStyle(glyph).color;
      const icon = glyph.querySelector('svg');
      if (icon && getComputedStyle(icon).stroke !== actual)
        return [`${kind} icon does not inherit its glyph colour`];
      return actual === expected ? [] : [`${kind} glyph: ${actual}, expected ${expected}`];
    });
    for (const surface of document.querySelectorAll('.astra-preview-popover__surface')) {
      const card = surface.querySelector(
        ':scope > .astra-preview-popover__scroll > .astra-record-preview',
      );
      const header = card?.querySelector(':scope > .astra-record-preview__header');
      if (!header || !header.getClientRects().length) continue;
      const outer = surface.getBoundingClientRect();
      const inner = header.getBoundingClientRect();
      const frame = getComputedStyle(surface);
      const padding = getComputedStyle(card);
      // astra-ui frames and insets the card; the theme adds nothing to either.
      // Geometry shows a frame the page's reset removed, and padding from any
      // host wrapper in between.
      if (!parseFloat(frame.borderTopWidth)) failures.push('Popover has no frame');
      const insets = {
        Top: inner.top - outer.top - parseFloat(frame.borderTopWidth),
        Left: inner.left - outer.left - parseFloat(frame.borderLeftWidth),
        Right: outer.right - inner.right - parseFloat(frame.borderRightWidth),
      };
      for (const [side, inset] of Object.entries(insets)) {
        const expected = parseFloat(padding[`padding${side}`]);
        if (Math.abs(inset - expected) > 0.5)
          failures.push(`Popover ${side.toLowerCase()} inset: ${inset}px, expected ${expected}px`);
      }
    }
    return failures;
  });
  if (failures.length) throw new Error(`${page.url()}: ${[...new Set(failures)].join('; ')}`);
}
