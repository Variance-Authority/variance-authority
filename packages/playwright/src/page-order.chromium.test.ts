import { existsSync } from 'node:fs';
import { chromium } from 'playwright';
import { describe, expect, it } from 'vitest';
import { digestBytes, type RenderDocument } from '@variance-authority/core/format';
import { createPlaywrightRenderer } from './renderer.js';

/**
 * A picture is a function of its document, whatever was painted before it.
 *
 * Every layer above skips work on that premise: an equal document is settled
 * without a paint, and a cached raster stands for a new one. A page is reused
 * between documents, so the premise is the renderer's to keep.
 */

const BROWSER_AVAILABLE = ((): boolean => {
  try {
    return existsSync(chromium.executablePath());
  } catch {
    return false;
  }
})();

if (!BROWSER_AVAILABLE) {
  console.warn(
    '\npackages/playwright (page order): skipped.' +
      '\n  no browser — npx playwright install chromium\n',
  );
}

const VIEWPORT = { width: 200, height: 120, deviceScaleFactor: 1, colorScheme: 'light' } as const;

function documentOf(id: string, html: string): RenderDocument {
  return {
    documentVersion: 1,
    subject: { id, kind: 'fixture' },
    html,
    frame: { html: {}, body: {}, ancestors: [] },
    css: [],
    viewport: VIEWPORT,
    inherited: {},
    fonts: [],
    diagnostics: [],
  };
}

const box = (id: string, width: number, height: number): RenderDocument =>
  documentOf(id, `<div data-va-path="0" style="width:${width}px;height:${height}px;background:#369"></div>`);

const TEXT = documentOf(
  'fixture:monospace',
  '<pre data-va-path="0" style="margin:0;font:13px monospace">mmmm iiii yarn</pre>',
);

describe.skipIf(!BROWSER_AVAILABLE)('createPlaywrightRenderer — order', () => {
  it.each([
    ['taller', box('fixture:tall', 100, VIEWPORT.height + 1)],
    ['wider', box('fixture:wide', VIEWPORT.width + 1, 50)],
  ])('paints the bytes a fresh page gives after a subject %s than the viewport', async (_, larger) => {
    const renderer = await createPlaywrightRenderer({ waitForFonts: false });

    try {
      const fresh = await renderer.render(TEXT);
      await renderer.render(larger);
      const after = await renderer.render(TEXT);

      expect(digestBytes(after.bytes!)).toBe(digestBytes(fresh.bytes!));
    } finally {
      await renderer.close();
    }
  });

  it('still refuses egress from a resource-closed document after a larger one', async () => {
    const renderer = await createPlaywrightRenderer({ waitForFonts: false });
    const closed = (document: RenderDocument): RenderDocument => ({ ...document, resources: {}, assets: {} });

    try {
      await renderer.render(closed(box('fixture:tall', 100, VIEWPORT.height + 1)));

      await expect(
        renderer.render(
          closed(
            documentOf(
              'fixture:socket',
              '<div data-va-path="0">x</div><script>new WebSocket("wss://escape.example/socket")</script>',
            ),
          ),
        ),
      ).rejects.toThrow('websocket wss://escape.example/socket');
    } finally {
      await renderer.close();
    }
  });
});
