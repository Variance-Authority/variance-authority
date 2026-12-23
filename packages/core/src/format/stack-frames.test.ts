import { describe, expect, it } from 'vitest';
import { isVendorPath, parseStackFrames } from './stack-frames.js';

/**
 * A `_debugStack` React actually constructed, read off a fiber in Chromium.
 *
 * Nothing was configured to produce it: the production transform (`jsxDEV` is
 * present because the dev server is a dev server, not because a plugin asked for
 * it), no `jsxImportSource`, no plugin. Frame zero is React's own runtime because
 * React is what threw; frame one is the component that wrote the element; the
 * rest is the renderer that called the component.
 */
const REACT_STACK = [
  'Error: react-stack-top-frame',
  '    at exports.jsxDEV (http://localhost:5199/.vite/deps/react_jsx-dev-runtime.js?v=1f109d73:244:30)',
  '    at Badge (http://localhost:5199/src/probe.jsx:4:26)',
  '    at Object.react_stack_bottom_frame (http://localhost:5199/.vite/deps/react-dom_client.js?v=1f109d73:18761:20)',
  '    at renderWithHooks (http://localhost:5199/.vite/deps/react-dom_client.js?v=1f109d73:5906:24)',
].join('\n');

describe('reading a stack an engine wrote', () => {
  const frames = parseStackFrames(REACT_STACK);

  it('drops the message line and keeps every frame', () => {
    expect(frames).toHaveLength(4);
  });

  it('reads position and name from a named frame', () => {
    expect(frames[1]).toEqual({
      url: 'http://localhost:5199/src/probe.jsx',
      line: 4,
      column: 26,
      function: 'Badge',
    });
  });

  it('keeps the query string, because it is part of the module identity', () => {
    // Two builds of the same dependency differ only here, and the URL is what
    // gets fetched to find the map.
    expect(frames[0]!.url).toBe(
      'http://localhost:5199/.vite/deps/react_jsx-dev-runtime.js?v=1f109d73',
    );
  });

  it('reads a frame with no function name', () => {
    expect(parseStackFrames('    at http://host/src/main.jsx:12:3')).toEqual([
      { url: 'http://host/src/main.jsx', line: 12, column: 3 },
    ]);
  });

  it('reads the file of a module awaited at its top level, which V8 names no function for', () => {
    expect(parseStackFrames('    at async file:///repo/a.mjs:12:3')).toEqual([
      { url: 'file:///repo/a.mjs', line: 12, column: 3 },
    ]);
  });

  it('reads the SpiderMonkey and JavaScriptCore form', () => {
    expect(parseStackFrames('App@http://host/src/app.jsx:23:26')).toEqual([
      { url: 'http://host/src/app.jsx', line: 23, column: 26, function: 'App' },
    ]);
  });

  it('reads a filesystem path, which is what a test runner reports', () => {
    const frames = parseStackFrames('    at Badge (/Users/x/app/src/probe.jsx:4:26)');
    expect(frames[0]?.url).toBe('/Users/x/app/src/probe.jsx');
  });

  it.each([
    ['an eval frame, whose inner position means nothing outside the eval',
      '    at eval (eval at fn (http://host/a.js:1:1), <anonymous>:2:3)'],
    ['a data URL, which no reviewer can open', '    at f (data:text/javascript,x:1:1)'],
    ['prose that is not a frame at all', 'Error: react-stack-top-frame'],
    ['a frame with no position', '    at Object.<anonymous> (native)'],
  ])('skips %s', (_case, line) => {
    expect(parseStackFrames(line)).toEqual([]);
  });

  it('has nothing to say about an empty stack', () => {
    expect(parseStackFrames('')).toEqual([]);
  });
});

describe('telling a dependency from the project', () => {
  it.each([
    '/app/node_modules/@emotion/react/jsx-runtime.js',
    'http://localhost:5199/.vite/deps/react_jsx-dev-runtime.js?v=1f109d73',
    '/app/.yarn/cache/react-npm-19.2.0.zip/node_modules/react/index.js',
    'webpack-internal:///./node_modules/react/index.js',
  ])('%s is a dependency', (path) => {
    expect(isVendorPath(path)).toBe(true);
  });

  it.each([
    'http://localhost:5199/src/probe.jsx',
    '/Users/x/app/src/components/Badge.tsx',
    'src/probe.jsx',
  ])('%s is the project', (path) => {
    expect(isVendorPath(path)).toBe(false);
  });
});
