import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it, vi } from 'vitest';

// The themes' Vite inlines `?inline` assets in development and in builds; the
// older Vite this test runner brings returns a path in development, so the
// test supplies what the themes get.
vi.mock('@astra-spec/brand/icons/favicon.ico?inline', async () => {
  const { readFileSync: read } = await import('node:fs');
  const { createRequire: requireFrom } = await import('node:module');
  const file = requireFrom(__filename).resolve('@astra-spec/brand/icons/favicon.ico');
  return { default: `data:image/x-icon;base64,${read(file).toString('base64')}` };
});

import { ASTRA_FAVICON } from '../src/favicon';

describe('ASTRA_FAVICON', () => {
  it('is the brand icon, byte for byte', () => {
    const file = readFileSync(
      createRequire(__filename).resolve('@astra-spec/brand/icons/favicon.ico'),
    );
    expect(Buffer.from(ASTRA_FAVICON.buffer).equals(file)).toBe(true);
  });

  it('is served as an ICO file', () => {
    expect(ASTRA_FAVICON.contentType).toBe('image/x-icon');
    // ICONDIR: reserved 0, type 1 for an icon, then the number of images.
    const [reserved, type, count] = new Uint16Array(ASTRA_FAVICON.buffer.slice(0, 6));
    expect([reserved, type]).toEqual([0, 1]);
    expect(count).toBeGreaterThan(0);
  });
});
