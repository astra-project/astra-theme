import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const entry = resolve(__dirname, '../styles/astra.css');
const css = readFileSync(entry, 'utf8');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((item) =>
    item.isDirectory()
      ? sourceFiles(join(dir, item.name))
      : /\.tsx?$/.test(item.name)
        ? [join(dir, item.name)]
        : [],
  );
}

/** Every `astra-*` name the theme's own source writes. */
function sourceNames(): Set<string> {
  return new Set(
    sourceFiles(resolve(__dirname, '../src')).flatMap((file) =>
      [...readFileSync(file, 'utf8').matchAll(/astra-[A-Za-z0-9_-]+/g)].map(
        ([name]) => name,
      ),
    ),
  );
}

describe('shared ASTRA stylesheet contract', () => {
  it('loads astra-ui, then maps MyST onto its roles', () => {
    const imports = [...css.matchAll(/^@import\s+"([^"]+)";/gm)].map(([, sheet]) => sheet);
    expect(imports).toEqual(['@astra-spec/ui/styles.css', '@astra-spec/ui/isolate.css']);
    expect(css.indexOf('@import')).toBeLessThan(css.search(/^:root \{/m));
    for (const token of ['bg', 'text', 'link', 'border', 'surface']) {
      expect(css).toMatch(new RegExp(`--myst-color-${token}: var\\(--astra-color-`));
    }
  });

  it('uses astra-ui role tokens, with no brand, specificity or scheme workarounds', () => {
    const uiTokens = readFileSync(
      createRequire(entry).resolve('@astra-spec/ui/styles/tokens.css'),
      'utf8',
    );
    const declared = new Set(
      [...`${uiTokens}\n${css}`.matchAll(/(--astra-[a-z0-9-]+)\s*:/g)].map(([, name]) => name),
    );
    const undeclared = [...css.matchAll(/var\((--astra-[a-z0-9-]+)/g)]
      .map(([, name]) => name)
      .filter((name) => !declared.has(name));
    expect([...new Set(undeclared)]).toEqual([]);
    expect(css).not.toMatch(
      /--astra-brand-|lightcone|:root:root|!important|data-astra-color-scheme/,
    );
    expect(css).not.toMatch(/--astra-font-size(?:-|:)/);
    expect(css).not.toContain('.astra-record-preview__header');
    expect(css).not.toContain('.astra-ref::before');
  });

  it('leaves astra-ui components to astra-ui', () => {
    const rules = css.replace(/\/\*[\s\S]*?\*\//g, '');
    // Every class the sheet styles is markup this theme writes around a
    // component; a rule for a class astra-ui emits would override it.
    const own = sourceNames();
    const styled = [...rules.matchAll(/\.(astra-[A-Za-z0-9_-]+)/g)].map(([, name]) => name);
    expect([...new Set(styled)].filter((name) => !own.has(name))).toEqual([]);
    // Isolation from MyST's reset, and the cascade layers, are astra-ui's.
    expect(rules).not.toMatch(/@layer|revert-layer/);
  });

  it('sets the article title header on a band, unless it has a banner image', () => {
    expect(css).toMatch(
      /\.myst-article-header:not\(:has\(> \.myst-article-header-background\)\) \{[^}]*background: var\(--astra-color-surface-muted\);[^}]*border-bottom: 1px solid var\(--astra-color-border\);/,
    );
  });

  it('sets a placed record on the article canvas, in a block of its own', () => {
    expect(css).toMatch(
      /^\.astra-placed \{\s*margin-block: 1\.25rem;\s*background: none;\s*\}/m,
    );
  });
});
