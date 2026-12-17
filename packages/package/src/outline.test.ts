import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { type Held, type Outline, outlineOf } from './outline.js';

const held = mkdtempSync(join(tmpdir(), 'variance-outline-'));
afterAll(() => rmSync(held, { recursive: true, force: true }));

let written = 0;

function outline(source: string, extension = 'ts'): Outline {
  const file = join(held, `at-${(written += 1)}.${extension}`);
  writeFileSync(file, source);
  return outlineOf(file, 'at.ts');
}

function named(holds: readonly Held[], name: string): Held {
  const found = holds.find((one) => one.name === name);
  if (found === undefined) throw new Error(`no ${name} among ${holds.map((one) => one.name ?? one.head).join(', ')}`);
  return found;
}

describe('what a file holds', () => {
  it('gives each declaration its lines, its head, its doc and whether it is exported', () => {
    const { holds, lines } = outline(
      'const LIMIT = 3;\n\n/** Pays it.\n * Once. */\nexport function pay(\n  sum: number,\n): number {\n  return sum + LIMIT;\n}\n\nfunction late() {\n  return 1;\n}\nexport { late };\n',
    );

    expect(lines).toBe(14);
    expect(named(holds, 'LIMIT')).toMatchObject({ first: 1, last: 1, exported: false });
    expect(named(holds, 'pay')).toMatchObject({ first: 5, last: 9, head: 'export function pay(sum: number): number', says: 'Pays it.', exported: true });
    expect(named(holds, 'late')).toMatchObject({ first: 11, last: 13, exported: true });
  });

  it('holds a nested function, a method and a long block inside what encloses them', () => {
    const { holds } = outline(
      'function outer(on: boolean) {\n  const inner = () => {\n    return 1;\n  };\n  if (on) {\n    inner();\n    inner();\n    inner();\n  }\n  return { stop() { return 2; } };\n}\nclass Till {\n  open() {}\n}\n',
    );

    const outer = named(holds, 'outer');
    expect(outer.holds.map((one) => [one.name ?? one.head, one.first, one.last])).toEqual([
      ['inner', 2, 4],
      ['if (on) {', 5, 9],
      ['stop', 10, 10],
    ]);
    expect(named(holds, 'Till').holds.map((one) => one.name)).toEqual(['open']);
  });

  it('lists the members of an enum and the private members of a class', () => {
    const { holds } = outline("enum Way {\n  In,\n  Out = 'out',\n}\nclass Till {\n  #sum = 0;\n  #add() {\n    this.#sum += 1;\n  }\n}\n");

    expect(named(holds, 'Way').members).toEqual([{ name: 'In', line: 2 }, { name: 'Out', line: 3 }]);
    expect(named(holds, 'Till').members).toEqual([{ name: '#sum', line: 6 }]);
    expect(named(holds, 'Till').holds.map((one) => one.name)).toEqual(['#add']);
  });

  it('lists no directive, no empty statement and no default export of a name', () => {
    const { holds } = outline("'use strict';\nconst rate = 1;\n;\nexport default rate;\n");

    expect(holds).toMatchObject([{ name: 'rate', first: 2, last: 2, exported: true }]);
  });

  it('reads an `else if` as part of the `if` that opens it, and lists no statement of several locals', () => {
    const { holds } = outline(
      'function pick(at: number) {\n  const low = () => 1, high = () => 2;\n  if (at === 1) {\n    low();\n    low();\n    low();\n  } else if (at === 2) {\n    const late = () => 3;\n    late();\n    high();\n    high();\n  }\n}\n',
    );

    const [chain, ...more] = named(holds, 'pick').holds;
    expect(more).toEqual([]);
    expect(chain).toMatchObject({ head: 'if (at === 1) {', first: 3, last: 12 });
    expect(chain?.holds.map((one) => one.name)).toEqual(['late']);
  });

  it('names a test by the call that declares it', () => {
    const { holds } = outline("describe('till', () => {\n  it('opens', () => {\n    open();\n    open();\n    open();\n  });\n});\n");

    expect(holds[0]).toMatchObject({ head: "describe('till', () => {", first: 1, last: 7 });
    expect(holds[0]?.holds[0]).toMatchObject({ head: "it('opens', () => {", first: 2, last: 6 });
  });

  it('lists the members of an interface with their lines', () => {
    const { holds } = outline('interface Till {\n  sum: number;\n  open(): void;\n}\n');

    expect(named(holds, 'Till').members).toEqual([{ name: 'sum', line: 2 }, { name: 'open', line: 3 }]);
  });

  it('reads JSX in a `.js` file', () => {
    expect(named(outline('export function Till() {\n  return <b>sum</b>;\n}\n', 'js').holds, 'Till')).toMatchObject({ first: 1, last: 3, exported: true });
  });

  it('names no field after the constant its computed key reads', () => {
    const { holds } = outline("const KEY = 'a';\nclass Till {\n  [KEY] = 1;\n  [KEY + 'b']() {\n    return 1;\n  }\n  sum = 2;\n}\n");

    expect(named(holds, 'Till').members).toEqual([{ name: 'sum', line: 7 }]);
    expect(named(holds, 'Till').holds).toMatchObject([{ head: "[KEY + 'b']()", first: 4, last: 6 }]);
  });

  it('gives a class made by a call its own members, and none of the class a method of it makes', () => {
    const { holds } = outline('const Till = class {\n  sum = 1;\n  make() {\n    return class {\n      rate = 2;\n    };\n  }\n};\n');

    expect(named(holds, 'Till').members).toEqual([{ name: 'sum', line: 2 }]);
    expect(named(holds, 'Till').holds[0]?.holds[0]?.members).toEqual([{ name: 'rate', line: 5 }]);
  });

  it('gives a declaration its own members, and none of a type written inside it', () => {
    const { holds } = outline(
      'function pay(on: { a: number }): { z: number } {\n  interface In { q: number }\n  return on as never;\n}\ninterface Till {\n  sum: { cents: number };\n}\ntype Both = { a: 1 } & { b: 2 };\n',
    );

    expect(['pay', 'Till', 'Both'].map((name) => named(holds, name).members.map((one) => one.name))).toEqual([[], ['sum'], ['a', 'b']]);
  });

  it('counts a method or a field without a body as a member, and an overload once', () => {
    const { holds } = outline(
      'export declare class Till {\n  open(sum: number): void;\n  close(): void;\n  total: number;\n}\nabstract class Desk {\n  abstract run(): void;\n  abstract size: string;\n  accessor on = 1;\n  ring(a: string): void;\n  ring(a: number): void;\n  ring(a: unknown): void {}\n}\n',
    );

    expect(named(holds, 'Till').members.map((one) => one.name)).toEqual(['open', 'close', 'total']);
    expect(named(holds, 'Desk').members.map((one) => one.name)).toEqual(['run', 'size', 'on']);
    expect(named(holds, 'Desk').holds.map((one) => one.name)).toEqual(['ring']);
  });

  it('lists what a module block declares, whatever its length', () => {
    const { holds } = outline("declare module 'x' {\n  export function go(): void;\n  interface Till { sum: number }\n  const rate: number;\n}\n");

    expect(holds[0]?.holds.map((one) => [one.name, one.first])).toEqual([['go', 2], ['Till', 3], ['rate', 4]]);
    expect(holds[0]?.holds[1]?.members.map((one) => one.name)).toEqual(['sum']);
  });

  it('lists a function that is returned, by its name when it has one', () => {
    const { holds } = outline('function make() {\n  return async function serve(req: string) {\n    if (req) {\n      go();\n      go();\n      go();\n    }\n  };\n}\nconst later = () => {\n  return (at: number) => {\n    go(at);\n  };\n};\n');

    expect(named(holds, 'make').holds).toMatchObject([{ name: 'serve', first: 2, last: 8, head: 'return async function serve(req: string)', holds: [{ first: 3, last: 7 }] }]);
    expect(named(holds, 'later').holds).toMatchObject([{ first: 11, last: 13, head: 'return (at: number)' }]);
  });

  it('begins a decorated class at its decorator, and its head at its name', () => {
    const { holds } = outline("const tag = 'x';\n@Part({ tag })\nclass Till {\n  @Input() open() {}\n}\n");

    expect(named(holds, 'Till')).toMatchObject({ first: 2, last: 5, head: 'class Till', uses: ['tag'], holds: [{ head: 'open()' }] });
  });
});

describe('what a declaration uses', () => {
  it('names the declarations and the imports of its file, by the line it reaches them on', () => {
    const { holds, imports } = outline(
      "import { read as load, type Sum } from './read.js';\nimport * as fs from 'node:fs';\nconst LIMIT = 3;\nfunction pay(sum: Sum) {\n  load(sum);\n  fs.existsSync('x');\n  return pay(LIMIT);\n}\n",
    );

    expect(imports).toEqual([
      { from: './read.js', names: ['load', 'Sum'], line: 1, exported: false },
      { from: 'node:fs', names: ['fs'], line: 2, exported: false },
    ]);
    expect(named(holds, 'pay').uses).toEqual(['Sum', 'load', 'fs', 'LIMIT']);
  });

  it('takes no name from a property, a key or a binding of its own', () => {
    const { holds } = outline(
      'const total = 1;\nconst rate = 2;\nconst sum = 3;\nfunction pay(rate: number, till: { total: number }) {\n  return { sum: till.total * rate };\n}\nfunction short() {\n  return { sum };\n}\n',
    );

    expect(named(holds, 'pay').uses).toEqual([]);
    expect(named(holds, 'short').uses).toEqual(['sum']);
  });

  it('takes no name a nested `var`, an `infer` or a mapped type binds', () => {
    const { holds } = outline(
      'const rate = 1;\ntype V = number;\ntype K = string;\nfunction pay(on: boolean) {\n  if (on) {\n    var rate = 2;\n  }\n  return rate;\n}\ntype Item<T> = T extends (infer V)[] ? V : never;\ntype Same<T> = { [K in keyof T]: T[K] };\n',
    );

    expect(['pay', 'Item', 'Same'].map((name) => named(holds, name).uses)).toEqual([[], [], []]);
  });

  it('says what each inner block uses, and no local of the function around it', () => {
    const { holds } = outline(
      'const rate = 2;\nfunction add() {}\nfunction pay() {\n  const rate = 1;\n  const inner = () => {\n    add();\n    return rate;\n  };\n  return inner;\n}\n',
    );

    expect(named(named(holds, 'pay').holds, 'inner').uses).toEqual(['add']);
  });

  it('reads a component as a use', () => {
    const { holds } = outline('const Row = () => null;\nconst Row2 = { Cell: Row };\nexport const Till = () => <Row2.Cell><Row Row2="a" /></Row2.Cell>;\n', 'tsx');

    expect(named(holds, 'Till').uses).toEqual(['Row', 'Row2']);
  });
});

describe('what a file takes from elsewhere', () => {
  it('lists a re-export as exported', () => {
    expect(outline("export { a, b as c } from './a.js';\nexport * from './b.js';\nimport './c.js';\n").imports).toEqual([
      { from: './a.js', names: ['a', 'c'], line: 1, exported: true },
      { from: './b.js', names: ['*'], line: 2, exported: true },
      { from: './c.js', names: [], line: 3, exported: false },
    ]);
  });

  it('lists what `import x = require()` takes', () => {
    expect(outline("import fs = require('node:fs');\nfs.statSync('.');\n").imports).toEqual([{ from: 'node:fs', names: ['fs'], line: 1, exported: false }]);
  });

  it('refuses a file that does not parse', () => {
    expect(() => outline('function (')).toThrow('does not parse');
  });
});
