import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const entry = resolve(__dirname, '../styles/astra.css');
const css = readFileSync(entry, 'utf8');

/** Every rule the browser ends up with: this sheet plus what it @imports. */
function loadCascade(file: string, seen = new Set<string>()): string {
  if (seen.has(file)) return '';
  seen.add(file);
  const source = readFileSync(file, 'utf8');
  let cascade = source;
  for (const [, specifier] of source.matchAll(/@import\s+"([^"]+)"/g)) {
    const target = specifier.startsWith('.')
      ? resolve(dirname(file), specifier)
      : createRequire(file).resolve(specifier);
    cascade += `\n${loadCascade(target, seen)}`;
  }
  return cascade;
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((item) =>
    item.isDirectory()
      ? sourceFiles(join(dir, item.name))
      : /\.tsx?$/.test(item.name)
        ? [join(dir, item.name)]
        : [],
  );
}

/**
 * Class tokens the renderers write into the DOM. Interpolated names
 * (`astra-type-glyph--${…}`) carry no literal to check, so they are skipped.
 */
function emittedClasses(): Map<string, string> {
  const patterns = [
    /className=\{?["'`]([^"'`]+)["'`]/g,
    /className:\s*["'`]([^"'`]+)["'`]/g,
    /nodeClassName\([^,]+,\s*["'`]([^"'`]+)["'`]\)/g,
    /triggerClassName\s*=\s*["'`]([^"'`]+)["'`]/g,
  ];
  const emitted = new Map<string, string>();
  for (const file of sourceFiles(resolve(__dirname, '../src'))) {
    const source = readFileSync(file, 'utf8');
    for (const pattern of patterns) {
      for (const [, value] of source.matchAll(pattern)) {
        for (const token of value.split(/\s+/)) {
          if (!token.startsWith('astra-') || token.includes('${')) continue;
          if (!emitted.has(token)) emitted.set(token, file);
        }
      }
    }
  }
  return emitted;
}

/**
 * Classes that are vocabulary rather than presentation, so they are expected
 * to have no rule of their own:
 *  - `astra-ref--value` is a MyST dispatch selector (see src/renderers.ts);
 *  - `astra-ref--decision` echoes the AST class MySTRA emits for decision
 *    refs, keeping the provenance anchor's markup identical to inline ones.
 */
const UNSTYLED_BY_DESIGN = new Set(['astra-ref--value', 'astra-ref--decision']);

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
    expect(css).not.toMatch(/--astra-brand-|lightcone|:root:root|!important|data-astra-color-scheme/);
    expect(css).not.toMatch(/--astra-font-size(?:-|:)/);
    expect(css).not.toContain('.astra-record-preview__header');
    expect(css).not.toContain('.astra-ref::before');
  });

  it('styles every class the renderers emit', () => {
    const cascade = loadCascade(entry);
    const styled = new Set(
      [...cascade.matchAll(/\.(astra-[A-Za-z0-9_-]+)/g)].map(([, name]) => name),
    );

    const orphans = [...emittedClasses()]
      .filter(([token]) => !styled.has(token) && !UNSTYLED_BY_DESIGN.has(token))
      .map(([token, file]) => `${token} (${file})`);

    expect(orphans).toEqual([]);
  });

  it('stacks a nested citation card above the shared preview it opens from', () => {
    // Both cards portal beside each other, so the citation must outrank the
    // shared preview level rather than a fixed number below it.
    expect(css).toMatch(
      /\.astra-citation-preview-portal\s+\.astra-citation-preview \{[^}]*z-index: calc\(var\(--astra-z-preview(?:, ?\d+)?\) \+ 1\);/,
    );
  });

  it('keeps registry identifiers visually identical when no anchor is available', () => {
    expect(css).toMatch(
      /\.astra-inputs \.astra-id,\s*\.astra-outputs \.astra-id \{[^}]*font-weight: 500;[^}]*text-decoration: underline;/,
    );
  });

  it('sets the article title header on a band, unless it has a banner image', () => {
    expect(css).toMatch(
      /\.myst-article-header:not\(:has\(> \.myst-article-header-background\)\) \{[^}]*background: var\(--astra-color-surface-muted\);[^}]*border-bottom: 1px solid var\(--astra-color-border\);/,
    );
  });
});
