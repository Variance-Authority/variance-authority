import { parseSync } from 'oxc-parser';
import { describe, expect, it } from 'vitest';
import { GOLDEN } from './__fixtures__/spliced-golden.js';
import { instrument } from './index.js';
import { nearestOwning, spliced, type Block, type InstrumentMode } from './spliced.js';

/**
 * The walk against its committed answers.
 *
 * A block numbered differently under the same instrumentation id is a recording
 * that attributes one region's arrivals to another, and nothing downstream could
 * tell. So this compares whole results — code, header offset, every block
 * field — against [`spliced-golden.ts`](./__fixtures__/spliced-golden.ts). A
 * change there is a change to every recording's identity, and wants a new
 * instrumentation id beside it.
 */

const MODES: readonly InstrumentMode[] = ['presence', 'entries'];

/** What a hand-written corpus has that a repository's sources may not. */
const FIXTURES: Readonly<Record<string, string>> = {
  'unicode.ts':
    'const é = "ü😀";\nfunction naïve(x: string) { if (x) { return "日本" } return x }\nnaïve(é);\n',
  'bom.js': '﻿"use strict";\nif (a) b();\n',
  'directives.js':
    '#!/usr/bin/env node\n"use strict";\n"use client";\nimport a from "a";\nexport * from "b";\nexport { c } from "c";\nwhile (a) { a-- }\n',
  'hoisted.ts':
    'import { x } from "./x";\nvi.mock("./x");\nconst spy = vi.hoisted(() => 1);\njest["mock"]("./y");\nif (x) spy();\n',
  'overloads.ts':
    'export function f(a: string): string;\nexport function f(a: number): number;\nexport function f(a: any) { return a ? a : 0 }\ndeclare function g(): void;\n',
  'abstract.ts':
    'abstract class A { abstract m(): void; abstract p: number; n() { return 1 } constructor(private readonly q = () => 2) {} }\n',
  'decorators.ts':
    '// leading\n@dec export class C { @field x = () => 1; @m() method(@p a) { try { a() } catch { b() } finally { c() } } }\n',
  'namespaces.ts':
    'namespace N { export const f = () => { for (const a of b) { if (a) break } } }\nenum E { A = 1, B }\nmodule M.Q { function g() {} }\n',
  'jsx.tsx':
    'export const App = () => <div onClick={() => (x ? a() : b())}>{items.map((i) => <i key={i} />)}</div>;\n',
  'keys.js':
    'const o = { 1: () => 1, 0x10: () => 2, 1e21: function () {}, 1.5: () => 3, 10n: () => 4, "s": () => 5, [k]: () => 6, [a.b]: () => 7, [`t`]: () => 8, null: () => 9, true: () => 10 };\nclass K { #p = () => 1; static { if (a) b() } get g() { return 1 } set s(v) { if (v) c() } }\n',
  'comments.ts':
    '/* a */\n// b\n\nexport default class { m() { switch (a) { case 1: b(); case 2: { c() } default: d() } } }\n',
  'await-first.js': 'await a();\nx();\n',
  'await-after-import.js': 'import a from "a";\nawait a();\nx();\n',
  'loops.js':
    'label: for (let i = 0; i < 3; i++) { do { continue label } while (f()) }\nfor (const k in o) if (k) g();\nfor await (const x of y) z();\n',
  'functions.js':
    'export default function () { return async () => { await (async function named() { await 1 })() } }\nexport const h = function* () { yield 1 };\nnew Thing(() => 1, function () {});\na.b.c = () => 1;\nx ||= () => 2;\n',
  'crossing.ts':
    'function probe() { if (x) return 1 }\nexport async function read(page) {\n  const a = await page.evaluate(() => { if (y) return 2 });\n  return page.$eval("a", (el) => el.id) ?? page.evaluate(probe) ?? (() => 3)();\n}\n',
  'empty.ts': '',
  'only-comment.ts': '// nothing\n',
  'directive-only.js': '"use strict";\n',
  'unknown.vue': 'export default { data() { return 1 } }\n',
  'broken.ts': 'if (',
  'regexp-key.js': 'const o = { [/x/]: () => 1 };\n',
  'lone-key.js': 'const o = { ["\\uD800x"]: () => 1, "\\uFFFD": () => 2 };\n',
};

describe('the walk', () => {
  it.each(Object.keys(FIXTURES).flatMap((file) => MODES.map((mode) => [file, mode] as const)))(
    'answers %s (%s) as committed',
    (file, mode) => {
      const whole = spliced(FIXTURES[file]!, file, mode);
      // Whether the text is a module says how a caller opens it, and a branch's guard says where a break
      // rewrites it: neither is part of the walk's identity.
      const answered = whole && (({ module: _, ...rest }) => rest)(whole);

      expect(answered === undefined ? null : { ...answered, blocks: answered.blocks.map(({ guard: _, ...block }) => block) })
        .toEqual(GOLDEN[`${file} (${mode})`]);
    },
  );

  it('says a text that neither imports nor exports is a script, as CommonJS is', () => {
    expect(spliced('module.exports = () => 1;\n', 'lib.js', 'presence')!.module).toBe(false);
    expect(spliced('module.exports = () => 1;\n', 'lib.cjs', 'presence')!.module).toBe(false);
    expect(spliced('export const f = () => 1;\n', 'lib.js', 'presence')!.module).toBe(true);
  });

  it('spells a regular expression as `String(value)` does', () => {
    expect(spliced(FIXTURES['regexp-key.js']!, 'regexp-key.js', 'presence')!.blocks[1]!.name).toBe('/x/');
  });

  it('escapes a lone surrogate in a name, and keeps a replacement character', () => {
    const names = spliced(FIXTURES['lone-key.js']!, 'lone-key.js', 'presence')!.blocks.map((block) => block.name);

    expect(names).toEqual(['', '\\uD800x', '\uFFFD']);
  });

  it('ends the last case before the default it adds, as minified code does not', () => {
    const source = 'function f(a){switch(a){case 1:return 1}return 0}';

    expect(parseSync('minified.js', instrument(source, 'minified.js')!.code).errors).toEqual([]);
  });

  it('leaves a source holding a lone surrogate uninstrumented', () => {
    expect(spliced('const a = "\uD800";\nif (a) b();\n', 'lone.js', 'presence')).toBeUndefined();
  });
});

describe('the header', () => {
  it.each([
    ['reexport-only.js', "export * from './a'\n"],
    ['bare-directive.js', '"use strict"'],
    ['hashbang-only.js', '#!/usr/bin/env node\n'],
  ])('declares the runtime as a statement of a module that is all prologue: %s', (file, source) => {
    const parsed = parseSync(file, instrument(source, file)!.code);
    const statements = parsed.program.body as readonly { type: string; declarations?: readonly { id: { name: string } }[] }[];

    expect(parsed.errors).toEqual([]);
    expect(statements.some((statement) => statement.declarations?.[0]?.id.name === '__vaL')).toBe(true);
  });

  it.each(['await-first.js', 'await-after-import.js'])(
    'declares the runtime in front of a first statement that opens with a probe: %s',
    (file) => {
      const code = instrument(FIXTURES[file]!, file)!.code;
      const statements = parseSync(file, code).program.body as readonly {
        type: string;
        declarations?: readonly { id: { name: string } }[];
      }[];
      const first = statements.findIndex((statement) => statement.type !== 'ImportDeclaration');

      expect(statements[first]).toMatchObject({
        type: 'VariableDeclaration',
        declarations: [{ id: { name: '__vaL' } }, {}],
      });
    },
  );
});

describe('nearestOwning', () => {
  const blocks = spliced('function outer(n) {\n  if (n) {\n    return () => { if (n > 1) return 2; };\n  }\n}\n', 'nested.js', 'presence')!.blocks;
  const byOrdinal = new Map(blocks.map((block) => [block.ordinal, block]));
  const owner = ({ owner: at }: Block): Block | undefined => (at === undefined ? undefined : byOrdinal.get(at));
  const isFunction = ({ kind }: Block): boolean => kind === 'function';

  it('climbs each owner from a region to the nearest that stops it, the region itself when it does, and the module root when none does', () => {
    const inner = blocks.find(({ kind, name }) => kind !== 'function' && name.startsWith('outer/') && name !== 'outer')!;
    const arrow = blocks.find(({ kind, name }) => kind === 'function' && name !== 'outer')!;
    const branch = blocks.find(({ kind, name }) => kind !== 'function' && kind !== 'module' && name === 'outer')!;

    expect(nearestOwning(inner, isFunction, owner)).toBe(arrow);
    expect(nearestOwning(branch, isFunction, owner).name).toBe('outer');
    expect(nearestOwning(arrow, isFunction, owner)).toBe(arrow);
    expect(nearestOwning(branch, () => false, owner).kind).toBe('module');
  });
});
