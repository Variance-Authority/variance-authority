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
  const laidOut = document.scrollingElement;
  const dark = view.matchMedia?.('(prefers-color-scheme: dark)')?.matches === true;
  return {
    width: queried(view, 'width', view.innerWidth, laidOut?.clientWidth),
    height: queried(view, 'height', view.innerHeight, laidOut?.clientHeight),
    deviceScaleFactor: view.devicePixelRatio === 0 ? 1 : view.devicePixelRatio,
    colorScheme: dark ? 'dark' : 'light',
  };
}

/**
 * The window's size, unless media queries were resolved against the root's.
 *
 * On a phone's page Chromium's `innerWidth` is what a visitor zoomed out sees:
 * 708 on a 412 px screen when the content is 700 px wide, and 981 on a page laid
 * out at 980. The root's size loses a scrollbar's width on a desktop, so each
 * is taken only when a query answers to it.
 */
function queried(view: Window, axis: 'width' | 'height', inner: number, root: number | undefined): number {
  const matches = (size: number): boolean => view.matchMedia?.(`(${axis}: ${size}px)`)?.matches === true;
  return root === undefined || root === inner || matches(inner) || !matches(root) ? inner : root;
}
