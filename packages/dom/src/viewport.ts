import type { Viewport } from '@variance-authority/core/format';

/**
 * The viewport a document is laid out in, read from its own window.
 *
 * The window rather than what a driver was configured with, because a page can
 * be opened, or switched, under options no configuration holds: a context a test
 * made, a spec's own device, an emulated colour scheme. Its width also differs
 * from the one asked for, in a frame a runner sizes, and under a phone's
 * emulation, where a page with no viewport meta lays out at 980 px inside a
 * 390 px window. Every media query the document resolved was resolved against
 * the answers here.
 */
export function viewportOf(document: Document): Viewport {
  const view = document.defaultView;
  if (view === null) {
    throw new Error(
      'variance needs a viewport and this document has none; ' +
        'a detached document has no declared size, so no two runs are comparable',
    );
  }
  const dark = view.matchMedia?.('(prefers-color-scheme: dark)')?.matches === true;
  return {
    width: view.innerWidth,
    height: view.innerHeight,
    deviceScaleFactor: view.devicePixelRatio === 0 ? 1 : view.devicePixelRatio,
    colorScheme: dark ? 'dark' : 'light',
  };
}
