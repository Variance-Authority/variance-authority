import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EXIT_CLEAN } from '../exit.js';
import { checkout, run } from './ask-packages.fixture.js';

/**
 * `variance ask` over a Rust item that napi or wasm-bindgen exports to
 * JavaScript. No Rust file imports it and JavaScript calls it, so an answer
 * that counts imports says which callers it left out.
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
    '',
  ].join('\n'),
  'packages/addon/src/calls.rs': 'use crate::guards::called_twice;\n\nfn walk() {\n    called_twice();\n}\n',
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
    expect(before).toMatch(/src\/mac\.rs:2, exported without being published, imported [^,]+, and exported to JavaScript through napi as `watchDir`$/m);

    // A row no edit touched is carried from the layer before, the export with it.
    writeFileSync(join(root, 'packages/addon/src/mac.rs'), '#[napi(js_name = "watchMac")]\npub fn watch_dir() {}\n');
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);
    const after = await ask('uses', 'watch_dir');
    expect(after).toContain('through napi as `watchMac`');
    expect(after).toContain('through napi as `watchTree`');
  });

  it('keeps the answer of an item no binding exports', async () => {
    checkout(ADDON);
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const out = await ask('uses', 'left_alone');
    expect(out).toContain('nothing in this workspace imports it');
    expect(out).not.toContain('JavaScript');
  });
});
