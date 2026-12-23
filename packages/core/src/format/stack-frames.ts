import type { StackFrame } from './provenance.js';

/**
 * Reading the frames of a stack, and telling a dependency's from the project's.
 *
 * A fact about JavaScript engines and package managers, with no opinion in it:
 * choosing *which* frame wrote an element is attribution's, in
 * `../attribute/stack.ts`.
 */

/**
 * V8: `    at App (http://host/src/probe.jsx:23:26)` — and the same without a
 * name for top-level code, which is why the parenthesised half is optional.
 *
 * `async`, `new` and `Object.<anonymous>` all land in the name, or `async` before
 * the URL where there is no name. That is fine:
 * nothing here reads the name, and a name that is slightly wrong costs nothing
 * where a *position* that is slightly wrong costs a reviewer an open file.
 */
const V8_FRAME = /^\s*at\s+(?:(.+?)\s+\()?(?:async\s+)?(.+?):(\d+):(\d+)\)?$/;

/** SpiderMonkey and JavaScriptCore: `App@http://host/src/probe.jsx:23:26`. */
const AT_FRAME = /^\s*(?:(.*?)@)(.+?):(\d+):(\d+)$/;

/**
 * The frames of a stack, in order, outermost call last.
 *
 * The message line is dropped, and so is any line neither engine format
 * recognises — a stack is diagnostic output rather than a data format, and a
 * frame that cannot be read is one fewer candidate rather than a failure.
 *
 * `eval` frames are deliberately not unwrapped. V8 writes them as
 * `at eval (eval at fn (http://host/a.js:1:1), <anonymous>:2:3)`, where two
 * positions are present and the inner one is meaningless outside the eval.
 * Taking the outer one would name the line that *called* `eval` as the line that
 * wrote the element, which is a confident wrong answer.
 */
export function parseStackFrames(stack: string): StackFrame[] {
  const frames: StackFrame[] = [];

  for (const raw of stack.split('\n')) {
    const line = raw.trimEnd();
    if (line === '' || line.includes('(eval at ')) continue;

    const match = V8_FRAME.exec(line) ?? AT_FRAME.exec(line);
    if (match === null) continue;

    const [, name, url = '', lineDigits = '', columnDigits = ''] = match;
    if (url === '' || url.startsWith('data:')) continue;

    const at = Number(lineDigits);
    const column = Number(columnDigits);
    if (!Number.isFinite(at) || !Number.isFinite(column) || at < 1) continue;

    frames.push({
      url,
      line: at,
      column,
      ...(name !== undefined && name !== '' ? { function: name } : {}),
    });
  }

  return frames;
}

/**
 * Whether a path belongs to a dependency rather than to the project: under
 * `node_modules`, in Vite's prebundled cache, or behind `webpack-internal:`.
 *
 * Asked of the served URL, which saves fetching a map for vendor code, and of
 * the path the map resolves to, which decides.
 */
export function isVendorPath(path: string): boolean {
  return (
    path.includes('node_modules') ||
    path.includes('/.vite/deps/') ||
    path.includes('/.yarn/') ||
    path.startsWith('webpack-internal:')
  );
}
