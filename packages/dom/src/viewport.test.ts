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

  // What Chromium answers on a 412 px phone: a page with no viewport meta tag,
  // and a fitted page whose content is 700 px wide.
  it.each([
    ['no viewport meta tag', { width: 981, height: 1996 }, { width: 980, height: 1995 }],
    ['content wider than the screen', { width: 708, height: 1442 }, { width: 412, height: 839 }],
  ])('is the size media queries match on a phone page with %s', (_, inner, laidOut) => {
    const view = {
      innerWidth: inner.width,
      innerHeight: inner.height,
      devicePixelRatio: 2,
      matchMedia: (query: string) => ({
        matches: query === `(width: ${laidOut.width}px)` || query === `(height: ${laidOut.height}px)`,
      }),
    };
    const scrollingElement = { clientWidth: laidOut.width, clientHeight: laidOut.height };
    expect(viewportOf({ defaultView: view, scrollingElement } as unknown as Document)).toMatchObject(laidOut);
  });

  it('is the window’s own size when no media query matches the scrolled area either', () => {
    const view = { innerWidth: 1280, innerHeight: 800, devicePixelRatio: 1, matchMedia: () => ({ matches: false }) };
    const scrollingElement = { clientWidth: 1265, clientHeight: 785 };
    expect(viewportOf({ defaultView: view, scrollingElement } as unknown as Document)).toMatchObject({ width: 1280, height: 800 });
  });
});
