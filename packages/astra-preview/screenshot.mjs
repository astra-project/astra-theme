#!/usr/bin/env node
// Screenshot the exported demo paper, the surface a pull request can change:
//
//   node packages/astra-preview/screenshot.mjs [--dir <export>] [--out <dir>] [--widths 1280,960,640]
//
// It captures every page of the export (run build.mjs first) in light and dark
// mode at each width, plus the hover preview and the record dialog each
// reference kind opens. The files are served with serve.mjs, so pages load as
// they do on the static host, and every capture runs the rendering checks.
import { existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { serve } from './serve.mjs';
import { checkRendering } from './check-rendering.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const option = (name, fallback) => {
  const index = args.indexOf(name);
  if (index < 0) return fallback;
  const value = args[index + 1];
  if (value === undefined || value.startsWith('--')) throw new Error(`${name} needs a value`);
  args.splice(index, 2);
  return value;
};
const dir = resolve(option('--dir', join(here, 'dist')));
const out = resolve(option('--out', join(here, 'screenshots/paper')));
const widths = option('--widths', '1280,960,640').split(',').map(Number);
if (args.length) throw new Error(`unknown arguments: ${args.join(' ')}`);
if (!existsSync(join(dir, 'index.html'))) {
  throw new Error(`no export in ${dir}; run node packages/astra-preview/build.mjs first`);
}

async function settle(page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(
      [...document.images]
        .filter((image) => !image.complete)
        .map(
          (image) =>
            new Promise((done) => {
              image.addEventListener('load', done);
              image.addEventListener('error', done);
            }),
        ),
    );
  });
  await page.waitForTimeout(400);
  await checkRendering(page);
}

// Every directory holding an index.html is a page; MyST writes <slug>/index.html.
const SKIP = new Set(['build', '_assets']);
const pages = [
  '/',
  ...readdirSync(dir, { withFileTypes: true })
    .filter(
      (entry) =>
        entry.isDirectory() &&
        !SKIP.has(entry.name) &&
        existsSync(join(dir, entry.name, 'index.html')),
    )
    .map((entry) => `/${entry.name}`)
    .sort(),
];
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

const port = 4320;
const base = `http://localhost:${port}`;
const server = serve(dir, port);
const browser = await chromium.launch();
let taken = 0;
try {
  for (const scheme of ['light', 'dark']) {
    for (const width of widths) {
      const context = await browser.newContext({
        viewport: { width, height: 900 },
        deviceScaleFactor: 1,
        colorScheme: scheme,
        reducedMotion: 'reduce',
      });
      const page = await context.newPage();
      page.on('pageerror', (error) => console.error(`[${page.url()}] ${error.message}`));
      for (const path of pages) {
        await page.goto(base + path, { waitUntil: 'load' });
        await settle(page);
        const slug = path === '/' ? 'index' : path.slice(1).replaceAll('/', '-');
        await page.screenshot({
          path: join(out, `${slug}--${scheme}--${width}.png`),
          fullPage: true,
        });
        taken += 1;
      }
      // The hover preview and the record dialogs, once per scheme at the widest viewport.
      if (width === widths[0]) {
        await page.goto(base + '/', { waitUntil: 'load' });
        await settle(page);
        // A reference in a closed dropdown, such as an output's provenance, is
        // in the page but cannot be hovered or clicked.
        const firstVisible = (selector) => page.locator(selector).filter({ visible: true }).first();
        const trigger = firstVisible('.astra-ref-trigger');
        if (await trigger.count()) {
          await trigger.scrollIntoViewIfNeeded();
          await trigger.hover();
          // `.astra-ui` is only the scoping wrapper; the popover surface is what must be on screen.
          await page
            .locator('.astra-preview-popover')
            .first()
            .waitFor({ timeout: 5000 })
            .catch(() => console.warn('no hover preview appeared'));
          await page.waitForTimeout(300);
          await page.screenshot({ path: join(out, `index--hover--${scheme}--${width}.png`) });
          taken += 1;
          await page.mouse.move(0, 0);
        }
        // Clicking a reference opens its record in a dialog; capture one per kind.
        for (const kind of ['input', 'decision', 'finding', 'prior_insight', 'output', 'value']) {
          const opener = firstVisible(
            `.astra-ref-trigger.astra-ref--${kind}, .astra-ref-trigger:has(.astra-ref--${kind})`,
          );
          if (!(await opener.count())) continue;
          await opener.scrollIntoViewIfNeeded();
          await opener.click();
          const dialog = page.locator('dialog[open]').first();
          if (
            !(await dialog.waitFor({ timeout: 5000 }).then(
              () => true,
              () => false,
            ))
          ) {
            console.warn(`no dialog opened from the first ${kind} reference`);
            continue;
          }
          await settle(page);
          await page.screenshot({
            path: join(out, `index--dialog-${kind}--${scheme}--${width}.png`),
          });
          taken += 1;
          await page.keyboard.press('Escape');
          await dialog.waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {});
        }
      }
      await context.close();
    }
  }
} finally {
  await browser.close();
  server.close();
}
console.log(`${taken} screenshots of ${pages.length} pages in ${out}`);
