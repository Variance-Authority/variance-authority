// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { viewportOf } from './viewport.js';

describe('the viewport a document is laid out in', () => {
  it('is refused for a document no window shows', () => {
    expect(() => viewportOf(document.implementation.createHTMLDocument())).toThrow(/this document has none/);
  });

  it.each([
    ['the density the window answers, as it answers it', 2.630000114440918, 2.630000114440918],
    ['1 for a window that answers zero', 0, 1],
  ])('names %s', (_, devicePixelRatio, density) => {
    const view = { innerWidth: 980, innerHeight: 1664, devicePixelRatio };
    expect(viewportOf({ defaultView: view } as unknown as Document).deviceScaleFactor).toBe(density);
  });

  it('is light on a page whose own `matchMedia` answers nothing', () => {
    const view = { innerWidth: 390, innerHeight: 844, devicePixelRatio: 3, matchMedia: () => undefined };
    expect(viewportOf({ defaultView: view } as unknown as Document).colorScheme).toBe('light');
  });
});
