import { describe, expect, it } from 'vitest';
import { sourceCut } from './coverage-rows.js';
import { editLines } from './edit-lines.js';
import { placeRegions } from './placed-regions.js';
import { hunksOf } from './placed.js';
import type { ExecutionBlock } from './reverse.js';
import { diffTexts } from './text-diff.js';

const FILE = 'src/subject.tsx';

/** The regions `recorded` is cut into, and the lines each named one has in `held`, by its name and path. */
function placedIn(recorded: string, held: string, file = FILE) {
  const blocks: ExecutionBlock[] = sourceCut(recorded, file, 'presence')!.rows.flatMap(({ kind, name, path, source, startLine, endLine }) =>
    startLine === undefined || endLine === undefined ? [] : [{ kind, name, path, source, startLine, endLine, crossings: [] }]);
  const hunks = hunksOf(diffTexts(recorded, held));
  const { regions: placed } = placeRegions({ file, blocks }, { edit: { held, hunks }, place: editLines(hunks).place });
  return (name: string, path = 'entry') => {
    const region = blocks.find((block) => block.name === name && block.path === path);
    if (region === undefined) throw new Error(`no region ${name} ${path} among ${blocks.map((block) => `${block.name} ${block.path}`).join(', ')}`);
    const lines = placed.get(region)?.lines;
    return lines === undefined ? undefined : [lines.startLine, lines.endLine];
  };
}

const EFFECT = 'function C({ id, onX }) {\n  useEffect(() => {\n    load(id);\n  }, [id]);\n}\n';

describe('where a region an edit touched stands', () => {
  it('has no place when a callback of its name was written beside it, since nothing tells the two apart', () => {
    const at = placedIn(EFFECT, 'function C({ id, onX }) {\n  useEffect(() => {\n    track();\n  }, []);\n  useEffect(() => {\n    load(id, onX);\n  }, [id, onX]);\n}\n');

    expect(at('C')).toEqual([1, 8]);
    expect(at('C/useEffect.arg0')).toBeUndefined();
  });

  it('is its own callback when that is the only one of its name', () => {
    expect(placedIn(EFFECT, EFFECT.replace('load(id);\n  }, [id]', 'load(id, onX);\n  }, [id, onX]'))('C/useEffect.arg0')).toEqual([2, 4]);
  });

  it('has no place when one of two callbacks of its name was removed and the other edited', () => {
    const two = 'function C({ id }) {\n  useEffect(() => {\n    track(id);\n  }, []);\n  useEffect(() => {\n    load(id);\n  }, [id]);\n}\n';
    const one = 'function C({ id }) {\n  useEffect(() => {\n    load(id, 1);\n  }, [id, 1]);\n}\n';

    expect(placedIn(two, one)('C/useEffect.arg0')).toBeUndefined();
  });

  it('is the branch between its own first and last lines when a branch was written inside it', () => {
    const recorded = 'function f(a, b) {\n  if (a) {\n    one();\n    two();\n  }\n}\n';
    const at = placedIn(recorded, recorded.replace('    two();\n', '    if (b) {\n      two();\n    }\n'));

    expect(at('f', 'if#0/then')).toEqual([2, 7]);
  });

  it('has no place when a function with no name was written above one the edit changed, though it took its number', () => {
    const old = "  (a) => {\n    log('old');\n    return a;\n  },\n";
    const at = placedIn(`export const all = [\n${old}];\n`, `export const all = [\n${old.replace('old', 'new')}${old.replace('(a)', '(a, b)')}];\n`);

    expect(at('anon#0')).toBeUndefined();
  });

  it('is its own method when a function written above renumbered the class with no name it is in', () => {
    const recorded = 'export default class {\n  onBegin() {\n    return 1;\n  }\n}\n';
    const at = placedIn(recorded, `export const pick = [() => 3];\n${recorded.replace('1', '1 + 2')}`);

    expect(at('anon#0/onBegin')).toEqual([3, 5]);
  });

  it('has no place when the text does not parse, and one an edit left alone keeps its own', () => {
    const recorded = 'export function a() {\n  return 1;\n}\nexport function b() {\n  return 2;\n}\n';
    const at = placedIn(recorded, `${recorded.replace('return 2;\n}', 'return 3; }\nexport function half() {\n}')}export function c( {\n`);

    expect(at('a')).toEqual([1, 3]);
    expect(at('b')).toBeUndefined();
  });

  it('has no place when the text holds it no more', () => {
    const recorded = 'export function f(a) {\n  return a;\n}\n';

    expect(placedIn(recorded, recorded.replace('function f', 'function g'))('f')).toBeUndefined();
  });

  it('has no place in a function the text holds no more, though the edit left its lines alone', () => {
    const recorded = 'export function f(items) {\n  for (const item of items) {\n    use(item);\n  }\n  items.forEach((item) => {\n    keep(item);\n  });\n  return 1;\n}\n';
    const at = placedIn(recorded, recorded.replace('function f(items)', 'function g(items, more)').replace('return 1', 'return more'));

    expect(at('f')).toBeUndefined();
    expect(at('f', 'for#0/body')).toBeUndefined();
    expect(at('f/forEach.arg0')).toBeUndefined();
  });

  it('has no place for a branch the edit carried unchanged into a function written under its own', () => {
    const body = '  if (a) {\n    one();\n  }\n  return a;\n}\n';
    const at = placedIn(`function f(a) {\n${body}`, `function f(a) {\n  return g(a);\n}\n\nfunction g(a) {\n${body}`);

    expect(at('f')).toEqual([1, 3]);
    expect(at('f', 'if#0/then')).toBeUndefined();
  });

  it.each([['before its first', 'save(q);\n  log(q);', 5, 6], ['after its last', 'log(q);\n  save(q);', 5, 6], ['on both sides', 'save(q);\n  log(q);\n\n  save(q);', 5, 8]])(
    'holds a line the edit wrote %s, though no line of its own was edited', (_side, written, startLine, endLine) => {
      const recorded = 'function pay(q) {\n  if (q < 0) {\n    return;\n  }\n  log(q);\n}\n';
      const at = placedIn(recorded, recorded.replace('log(q);', written));

      expect(placedIn(recorded, `${recorded}// more\n`)('pay', 'if#0/after')).toEqual([5, 5]);
      expect(at('pay', 'if#0/after')).toEqual([startLine, endLine]);
    });

  it('holds what was appended to it in a language that closes no function with a line of its own', () => {
    const recorded = 'def a(x):\n    y = x\n    save(y)\n\ndef b():\n    return 1\n';

    const at = placedIn(recorded, recorded.replace('save(y)\n', 'save(y)\n    log(y)\n'), 'src/subject.py');
    expect(at('a')).toEqual([1, 4]);
    expect(at('b')).toEqual([6, 7]);
    // The last function ends the file, so no region's own lines were edited.
    expect(placedIn(recorded, `${recorded}    return 2\n`, 'src/subject.py')('b')).toEqual([5, 7]);
  });

  it('has no place when it took in lines of a function whose first line the edit removed', () => {
    const recorded = 'def a(x):\n    save(x)\n\ndef b():\n    return 1\n';

    expect(placedIn(recorded, recorded.replace('def b():\n', ''), 'src/subject.py')('a')).toBeUndefined();
  });

  it('has no place when the edit put lines that were there before it, or a second part like it, on its side', () => {
    const early = (more: string) => `  if (${more}) {\n    return;\n  }\n`;
    const pay = (body: string) => `function pay(q) {\n${body}}\n`;

    // The guard moved above the lines that had run before it.
    const ran = '  one(q);\n  two(q);\n  three(q);\n  four(q);\n';
    const moved = placedIn(pay(`${ran}${early('q < 0')}  log(q);\n`), pay(`${early('q < 0')}${ran}  log(q);\n`));
    expect(moved('pay', 'if#0/after')).toBeUndefined();

    const recorded = pay(`${early('q < 0')}  log(q);\n`);
    const guarded = pay(`${early('q < 0')}${early('q > 9')}  log(q);\n`);
    expect(placedIn(recorded, guarded)('pay', 'if#0/after')).toEqual([8, 8]);
    expect(placedIn(recorded, guarded.replace('log(q);', 'log(q);\n  save(q);'))('pay', 'if#0/after')).toBeUndefined();
  });

  it('holds what was appended to it under a blank line that was there before', () => {
    const recorded = 'def a(x):\n    save(x)\n\ndef b():\n    return 1\n';

    expect(placedIn(recorded, recorded.replace('def b', '    log(x)\n\ndef b'), 'src/subject.py')('a')).toEqual([1, 4]);
  });

  it('has no place in a language whose functions the cut does not read, where one written under it would be counted as its own', () => {
    const recorded = 'class A {\n  int a() {\n    return 1;\n  }\n  int b() {\n    return 2;\n  }\n}\n';
    const held = recorded.replace('return 2;\n  }\n', 'return 3; }\n  int c() {\n    return 4;\n  }\n');
    const hunks = hunksOf(diffTexts(recorded, held));
    const region = (kind: 'module' | 'function', name: string, startLine: number, endLine: number): ExecutionBlock =>
      ({ kind, name, path: 'entry', source: true, startLine, endLine, crossings: [] });
    const whole = region('module', '', 1, 8);
    const a = region('function', 'a', 2, 4);
    const b = region('function', 'b', 5, 7);
    const { regions: placed } = placeRegions({ file: 'src/A.java', blocks: [whole, a, b] }, { edit: { held, hunks }, place: editLines(hunks).place });

    expect(placed.get(whole)?.lines).toEqual({ startLine: 1, endLine: 10 });
    expect(placed.get(a)).toEqual({ lines: { startLine: 2, endLine: 4 }, moved: false });
    expect(placed.get(b)).toEqual({ moved: true });
  });
});
