import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { existsSync } from 'node:fs';
import { chromium } from 'playwright';
import { describe, expect, it } from 'vitest';
import { digestBytes, type RenderDocument } from '@variance-authority/core/format';
import { createPlaywrightRenderer } from './renderer.js';

/**
 * A subject larger than the viewport does not change the next picture.
 *
 * Every layer above skips work on the premise that an equal document gives an
 * equal picture: it is settled without a paint, and a cached raster stands for a
 * new one. A page is reused between documents, so the renderer has to keep it.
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

  it('paints the bytes a fresh page gives after a larger subject whose render threw', async () => {
    const renderer = await createPlaywrightRenderer({ waitForFonts: false });
    // Chromium resizes the page to photograph past it, so this asks mid-capture.
    const late = documentOf(
      'fixture:late',
      `<div data-va-path="0" style="height:${VIEWPORT.height + 1}px">x</div>
       <script>addEventListener('resize', () => fetch('https://escape.example/late').catch(() => {}))</script>`,
    );

    try {
      const text = { ...TEXT, resources: {}, assets: {} };
      const fresh = await renderer.render(text);
      await expect(renderer.render({ ...late, resources: {}, assets: {} })).rejects.toThrow('escape.example/late');
      const after = await renderer.render(text);

      expect(digestBytes(after.bytes!)).toBe(digestBytes(fresh.bytes!));
    } finally {
      await renderer.close();
    }
  });

  it('still loads an image from localhost into an open document after a larger one', async () => {
    const server = createServer((_, response) => {
      response.setHeader('content-type', 'image/svg+xml');
      response.end('<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><rect width="20" height="20" fill="red"/></svg>');
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    const image = documentOf('fixture:image', `<div data-va-path="0"><img src="http://127.0.0.1:${port}/a.svg"></div>`);
    const renderer = await createPlaywrightRenderer({ waitForFonts: false });

    try {
      const fresh = await renderer.render(image);
      await renderer.render(box('fixture:tall', 100, VIEWPORT.height + 1));
      const after = await renderer.render(image);

      expect(digestBytes(after.bytes!)).toBe(digestBytes(fresh.bytes!));
    } finally {
      await renderer.close();
      await new Promise((resolve) => server.close(resolve));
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
