import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EXIT_CLEAN } from '../exit.js';
import { checkout, run } from './ask-packages.fixture.js';

/**
 * `variance ask` over a Rust item that napi or wasm-bindgen exports to
 * JavaScript. No Rust file imports it and JavaScript calls it, so `uses` lists
 * the lines of its package that name it there, and an answer that cannot says
 * which callers it left out.
 */

const cwd = process.cwd();

beforeEach(() => {
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-js-export-cache-')));
});

afterEach(() => {
  process.chdir(cwd);
  vi.unstubAllEnvs();
});

const ADDON = {
  'packages/addon/Cargo.toml': '[package]\nname = "addon"\nversion = "0.1.0"\n',
  'packages/addon/src/lib.rs': 'mod guards;\nmod calls;\n',
  'packages/addon/src/guards.rs': [
    '#[napi(catch_unwind)]', //                            1
    'pub fn region_guards() {}', //                        2
    '', //                                                 3
    '#[napi(js_name = "guardMemory", catch_unwind)]', //   4
    'pub fn guard_napi() {}', //                           5
    '', //                                                 6
    '#[wasm_bindgen]', //                                  7
    'pub fn read_page() {}', //                            8
    '', //                                                 9
    'pub fn left_alone() {}', //                           10
    '', //                                                 11
    '#[napi]', //                                          12
    'pub fn called_twice() {}', //                         13
    '', //                                                 14
    '#[napi]', //                                          15
    'fn kept_here() {}', //                                16
    'mod inner {', //                                      17
    '    #[napi]', //                                      18
    '    pub fn held_inside() {}', //                      19
    '}', //                                                20
    '',
  ].join('\n'),
  'packages/addon/src/calls.rs': 'use crate::guards::called_twice;\n\nfn walk() {\n    called_twice();\n}\n',
};

/** The addon with the TypeScript of its package: a type that declares the addon, its callers, and lines that only share a name. */
const CALLED = {
  ...ADDON,
  'packages/addon/package.json': JSON.stringify({ name: '@acme/addon' }),
  'packages/addon/src/native.ts': [
    'export interface Native {', //                                          1
    '  regionGuards(): number;', //                                          2
    '  guardMemory?(): void;', //                                            3
    '  calledTwice(): void;', //                                             4
    '}', //                                                                  5
    'declare const load: () => Native;', //                                  6
    "export const entry = <Name extends 'regionGuards' | 'guardMemory'>(name: Name): Native[Name] => load()[name];", // 7
    '',
  ].join('\n'),
  'packages/addon/src/callers.ts': [
    "import { entry, type Native } from './native.js';", //                  1
    '// regionGuards is in a comment, and is no caller.', //                 2
    "export const guards = () => entry('regionGuards')();", //               3
    'export const both = (addon: Native) => addon.regionGuards();', //       4
    "export const indexed = (addon: Native) => addon['regionGuards']();", // 5
    'export const memory = (addon: Native) => addon.guardMemory?.();', //    6
    '',
  ].join('\n'),
  // A function, a class and a module that only share the name, and what reads them.
  'packages/addon/src/shape.ts': 'export function regionGuards(): number {\n  return 1;\n}\nexport class Fence {\n  regionGuards() {\n    return 2;\n  }\n  all() {\n    return this.regionGuards();\n  }\n}\n',
  'packages/addon/src/shaped.ts': [
    "import { Fence, regionGuards } from './shape.js';", //                  1
    "import * as shape from './shape.js';", //                               2
    'export const own = regionGuards();', //                                 3
    'export const whole = shape.regionGuards();', //                         4
    'export const fenced = (fence: Fence) => fence.regionGuards();', //      5
    '',
  ].join('\n'),
  'packages/addon/src/shape.test.ts': "import { regionGuards } from './shape.js';\ndescribe('regionGuards', () => {\n  it.only('regionGuards', () => regionGuards());\n});\n",
  // Another package may hold a member of that name, and it is not this addon's.
  'apps/app/src/guarded.ts': 'export const guarded = (other: { regionGuards(): void }) => other.regionGuards();\n',
};

/** The places the answer lists under the JavaScript uses of `name`. */
const javaScriptUses = (out: string, name: string): string[] => {
  const after = out.split(`matched by the name \`${name}\``)[1]?.split('\n\n')[1] ?? '';
  return after.split('\n').filter((line) => line !== '' && !/^(Snapshot |No recording was read)/.test(line));
};

const ask = async (question: 'uses' | 'symbol', name: string): Promise<string> => {
  const { code, out } = await run(['ask', question, '--name', name]);
  expect(code).toBe(EXIT_CLEAN);
  return out;
};

describe('variance ask over a Rust item exported to JavaScript', () => {
  it.each([
    ['region_guards', 'napi', 'regionGuards'],
    ['guard_napi', 'napi', 'guardMemory'],
    ['read_page', 'wasm-bindgen', 'read_page'],
  ])('says `%s` is exported through %s as `%s`, and that its JavaScript callers are not counted', async (name, through, as) => {
    checkout(ADDON);
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    for (const question of ['uses', 'symbol'] as const) {
      const out = await ask(question, name);
      expect(out).toContain(`\`${name}\` is exported to JavaScript through ${through} as \`${as}\`, and its JavaScript callers are not counted.`);
      expect(out).toMatch(/no Rust file in this workspace imports it/i);
      expect(out).not.toMatch(/nothing in this workspace imports it/i);
    }
  });

  it('says the same beside the Rust files that do import it', async () => {
    checkout(ADDON);
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const out = await ask('uses', 'called_twice');
    expect(out).toMatch(/^packages\/addon\/src\/calls\.rs:1\b/m);
    expect(out).toContain('`called_twice` is exported to JavaScript through napi as `calledTwice`, and its JavaScript callers are not counted.');
  });

  it('says it of each declaration that shares the name, on its line and answered whole', async () => {
    const root = checkout({
      ...ADDON,
      'packages/addon/src/lib.rs': 'mod guards;\nmod calls;\nmod mac;\nmod linux;\n#[cfg(target_os = "macos")]\npub use mac::watch_dir;\n#[cfg(target_os = "linux")]\npub use linux::watch_dir;\n',
      'packages/addon/src/mac.rs': '#[napi]\npub fn watch_dir() {}\n',
      'packages/addon/src/linux.rs': '#[napi(js_name = "watchTree")]\npub fn watch_dir() {}\n',
    });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const before = await ask('uses', 'watch_dir');
    expect(before).toContain('`watch_dir` is exported to JavaScript through napi as `watchTree`, and its JavaScript callers are not counted.');
    expect(before).toMatch(/src\/mac\.rs:2, exported without being published, imported [^,;]+; it is exported to JavaScript through napi as `watchDir`, and its JavaScript callers are not counted$/m);

    // A row no edit touched is carried from the layer before, the export with it.
    writeFileSync(join(root, 'packages/addon/src/mac.rs'), '#[napi(js_name = "watchMac")]\npub fn watch_dir() {}\n');
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);
    const after = await ask('uses', 'watch_dir');
    expect(after).toContain('through napi as `watchMac`');
    expect(after).toContain('through napi as `watchTree`');
  });

  it('names every export of an item a `cfg` writes twice, and of one folded under a published namesake', async () => {
    checkout({
      ...ADDON,
      'packages/addon/src/guards.rs': '#[cfg(not(feature = "node"))]\npub fn start_it() {}\n#[cfg(feature = "node")]\n#[napi]\npub fn start_it() {}\n#[cfg(unix)]\n#[napi(js_name = "openUnix")]\npub fn open_it() {}\n#[cfg(windows)]\n#[napi(js_name = "openWindows")]\npub fn open_it() {}\n#[napi]\npub fn greet() {}\n',
    });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const start = await ask('uses', 'start_it');
    expect(start).toContain('`start_it` is exported to JavaScript through napi as `startIt`');
    expect(start).not.toContain('nothing in this workspace imports it');
    expect(await ask('uses', 'open_it')).toContain('is exported to JavaScript through napi as `openUnix` and through napi as `openWindows`');
    expect(await ask('uses', 'greet')).toMatch(/src\/guards\.rs:13, exported without being published, imported by no Rust file; it is exported to JavaScript through napi as `greet`, and its JavaScript callers are not counted$/m);
  });

  it('says it of an item Rust does not export, and limits who can name it to Rust', async () => {
    checkout(ADDON);
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    expect(await ask('uses', 'kept_here')).toContain('so only its module and the modules inside it can name it in Rust; it is exported to JavaScript through napi as `keptHere`, and its JavaScript callers are not counted.');
    const kept = await ask('symbol', 'kept_here');
    expect(kept).toContain('`kept_here` is exported to JavaScript through napi as `keptHere`, and its JavaScript callers are not counted.');
    expect(kept).toContain('Only the module it is declared in, and the modules inside that one, can name it in Rust: it is not `pub`.');
    expect(await ask('uses', 'held_inside')).toContain('who can reach it in Rust is not recorded; it is exported to JavaScript through napi as `heldInside`');
    expect(await ask('symbol', 'held_inside')).toContain('is exported to JavaScript through napi as `heldInside`');
  });

  it('lists the lines of its package that call it, apart from the Rust uses and from what only shares the name', async () => {
    checkout(CALLED);
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const out = await ask('uses', 'region_guards');
    expect(javaScriptUses(out, 'regionGuards')).toEqual([
      'packages/addon/src/callers.ts:3 — passed as a string',
      'packages/addon/src/callers.ts:4 — read',
      'packages/addon/src/callers.ts:5 — read',
    ]);
    expect(out).toContain('JavaScript uses in @acme/addon, matched by the name `regionGuards`, which `Native` declares at packages/addon/src/native.ts:2:');
    expect(out).toContain('`region_guards` is exported to JavaScript through napi as `regionGuards`.');
    expect(out).toMatch(/no Rust file in this workspace imports it/i);
    expect(out).not.toContain('JavaScript callers are not counted');

    // The name `js_name` writes is the one looked for.
    expect(javaScriptUses(await ask('uses', 'guard_napi'), 'guardMemory')).toEqual(['packages/addon/src/callers.ts:6 — read']);
  });

  it('cuts the JavaScript uses at `--limit` and counts the rest', async () => {
    checkout(CALLED);
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const { out } = await run(['ask', 'uses', '--name', 'region_guards', '--limit', '1']);
    expect(javaScriptUses(out, 'regionGuards')).toEqual(['packages/addon/src/callers.ts:3 — passed as a string', '… 2 more not shown; a higher `--limit` shows them.']);
  });

  it('lists the JavaScript uses of a declaration answered by `--file`, under the name it exports', async () => {
    checkout({
      ...CALLED,
      'packages/addon/src/lib.rs': 'mod mac;\nmod linux;\n',
      'packages/addon/src/mac.rs': '#[napi(js_name = "watchMac")]\npub fn watch_dir() {}\n',
      'packages/addon/src/linux.rs': '#[napi(js_name = "watchLinux")]\npub fn watch_dir() {}\n',
      'packages/addon/src/watch.ts': 'interface Watch {\n  watchMac(): void;\n  watchLinux(): void;\n}\nexport const mac = (addon: Watch) => addon.watchMac();\nexport const linux = (addon: Watch) => addon.watchLinux();\n',
    });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const { out } = await run(['ask', 'uses', '--name', 'watch_dir', '--file', 'packages/addon/src/mac.rs']);
    expect(javaScriptUses(out, 'watchMac')).toEqual(['packages/addon/src/watch.ts:5 — read']);
    expect(out).not.toContain('watchLinux');
  });

  it('says no JavaScript caller was found where no type declares the name, or nothing reads it, and never that it is unused', async () => {
    checkout(CALLED);
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const kept = await ask('uses', 'kept_here');
    expect(kept).toContain('No JavaScript caller of `keptHere` was found in @acme/addon: no interface or type there declares the name.');
    const twice = await ask('uses', 'called_twice');
    expect(twice).toMatch(/^packages\/addon\/src\/calls\.rs:1\b/m);
    expect(twice).toContain('No JavaScript caller of `calledTwice` was found in @acme/addon: `Native` declares the name at packages/addon/src/native.ts:4, and no line there reads it off a value or passes it as a string.');
    for (const out of [kept, twice]) expect(out).not.toContain('unused');
  });

  it('keeps saying the JavaScript callers are not counted under `--consumer`, which lists none of them', async () => {
    checkout({ ...CALLED, 'packages/addon/src/kept.ts': 'export const kept = (addon: { keptHere(): void }) => addon.keptHere();\n' });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const { out } = await run(['ask', 'uses', '--name', 'kept_here', '--consumer', 'packages/addon/src/kept.ts']);
    expect(out).toContain('it is exported to JavaScript through napi as `keptHere`, and its JavaScript callers are not counted');
  });

  it('says of a struct or an enum, which may be only a type in JavaScript, that its callers are not counted', async () => {
    checkout({
      ...CALLED,
      'packages/addon/src/lib.rs': 'mod shapes;\n',
      'packages/addon/src/shapes.rs': '#[napi(object)]\npub struct RegionRow {}\n#[napi]\npub enum RegionKind { Near }\n',
      'packages/addon/src/rows.ts': 'export interface RegionRow {}\n',
    });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    for (const name of ['RegionRow', 'RegionKind']) {
      const { out } = await run(['ask', 'uses', '--name', name, '--file', 'packages/addon/src/shapes.rs']);
      expect(out).toContain(`\`${name}\` is exported to JavaScript through napi as \`${name}\`, and its JavaScript callers are not counted.`);
      expect(out).not.toContain('No JavaScript caller');
    }
  });

  it('names a caller file that changed since the index, and does not say there is no caller', async () => {
    const root = checkout(CALLED);
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);
    writeFileSync(join(root, 'packages/addon/src/callers.ts'), `\n${CALLED['packages/addon/src/callers.ts']}`);

    const { out } = await run(['ask', 'uses', '--name', 'region_guards']);
    expect(out).toContain('The current text of packages/addon/src/callers.ts could not be matched to the source index. Run `variance index` before reading its use lines.');
    expect(out).not.toContain('No JavaScript caller');
    expect(out).not.toMatch(/callers\.ts:\d/);
  });

  it('lists a line that also reads the name off a class or a module, and not one that reads it off those alone', async () => {
    checkout({
      ...CALLED,
      'packages/addon/src/beside.ts': [
        "import { Fence } from './shape.js';", //                                                                        1
        "import * as shape from './shape.js';", //                                                                       2
        "import { entry, type Native } from './native.js';", //                                                          3
        'export const a = (f: Fence, addon: Native) => { f.regionGuards(); addon.regionGuards(); };', //                 4
        "export const b = (f: Fence) => { f.regionGuards(); entry('regionGuards')(); };", //                             5
        'export const c = (f: Fence) => { f.regionGuards(); f.regionGuards(); };', //                                    6
        'export const d = (f: Fence) => { f.regionGuards(); shape.regionGuards(); };', //                                7
        'export const e = (addon: Native) => { shape.regionGuards(); addon.regionGuards(); };', //                       8
        '',
      ].join('\n'),
    });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    expect(javaScriptUses(await ask('uses', 'region_guards'), 'regionGuards').filter((line) => line.includes('beside.ts'))).toEqual([
      'packages/addon/src/beside.ts:4 — read',
      'packages/addon/src/beside.ts:5 — passed as a string',
      'packages/addon/src/beside.ts:8 — read',
    ]);
  });

  it('lists a name passed as a template or with a type, and no computed write or benchmark title', async () => {
    checkout({
      ...CALLED,
      'packages/addon/src/spelled.ts': [
        "import { entry, type Native } from './native.js';", //                                        1
        'export const template = () => entry(`regionGuards`)();', //                                   2
        "export const typed = () => entry('regionGuards' as const)();", //                             3
        "export const faked = (addon: Native) => { (addon as any)['regionGuards'] = () => 1; };", //   4
        "bench('regionGuards', () => {});", //                                                         5
        '',
      ].join('\n'),
    });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    expect(javaScriptUses(await ask('uses', 'region_guards'), 'regionGuards').filter((line) => line.includes('spelled.ts'))).toEqual([
      'packages/addon/src/spelled.ts:2 — passed as a string',
      'packages/addon/src/spelled.ts:3 — passed as a string',
    ]);
  });

  it('leaves out what the index ties to a class or a type of another package', async () => {
    checkout({
      ...CALLED,
      'packages/far/package.json': JSON.stringify({ name: '@acme/far', exports: './src/index.ts' }),
      'packages/far/src/index.ts': 'export class Far {\n  regionGuards() {\n    return 1;\n  }\n}\nexport interface FarType {\n  regionGuards(): void;\n}\n',
      'packages/addon/package.json': JSON.stringify({ name: '@acme/addon', dependencies: { '@acme/far': 'workspace:*' } }),
      'packages/addon/src/far.ts': [
        "import type { Far, FarType } from '../../far/src/index.js';", //              1
        'export const one = (far: Far) => far.regionGuards();', //                     2
        'export const two = (far: FarType) => far.regionGuards();', //                 3
        'export const own = (addon: ReturnType<typeof load>) => addon.regionGuards();', // 4
        '',
      ].join('\n'),
    });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    expect(javaScriptUses(await ask('uses', 'region_guards'), 'regionGuards').filter((line) => line.includes('/far.ts'))).toEqual(['packages/addon/src/far.ts:4 — read']);
  });

  it('lists a destructure the index ties to the type that declares the addon, when it is the only use', async () => {
    checkout({
      ...CALLED,
      'packages/addon/src/taken.ts': "import type { Native } from './native.js';\nexport const taken = ({ calledTwice }: Native) => calledTwice();\nexport const fake: Native = { regionGuards: () => 1, calledTwice() {} };\n",
    });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    expect(javaScriptUses(await ask('uses', 'called_twice'), 'calledTwice')).toEqual(['packages/addon/src/taken.ts:2 — destructure']);
  });

  it('leaves out a line that reads the name off two values of one class', async () => {
    checkout({
      ...CALLED,
      'packages/addon/src/pair.ts': "import type { Fence } from './shape.js';\nimport type { Native } from './native.js';\nexport const pair = (a: Fence, b: Fence) => a.regionGuards() + b.regionGuards();\nexport const three = (a: Fence, b: Fence, addon: Native) => a.regionGuards() + b.regionGuards() + addon.regionGuards();\n",
    });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    expect(javaScriptUses(await ask('uses', 'region_guards'), 'regionGuards').filter((line) => line.includes('pair.ts'))).toEqual(['packages/addon/src/pair.ts:4 — read']);
  });

  it('keeps the answer of an item no binding exports', async () => {
    checkout(ADDON);
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const out = await ask('uses', 'left_alone');
    expect(out).toContain('nothing in this workspace imports it');
    expect(out).not.toContain('JavaScript');
  });
});
