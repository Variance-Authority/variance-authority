import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EXIT_CLEAN } from '../exit.js';
import { checkout, run } from './ask-packages.fixture.js';

/**
 * `variance ask uses` over the paths a Rust file names an item by. A `use` is
 * one; a type or an expression written as `crate::a::Name`, and a `super::`
 * that climbs from a module `#[path]` put beside its parent, are the others,
 * each resolved through the module tree the crate's `mod` lines declare.
 */

const cwd = process.cwd();

beforeEach(() => {
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-rust-paths-cache-')));
});

afterEach(() => {
  process.chdir(cwd);
  vi.unstubAllEnvs();
});

const KIT = {
  'packages/kit/Cargo.toml': '[package]\nname = "kit"\nversion = "0.1.0"\n',
  'packages/kit/src/lib.rs': 'mod graph;\nmod flows;\nmod lexicon;\n',
  'packages/kit/src/graph.rs': 'pub(crate) struct Limits;\n\npub(crate) fn reach() {}\n',
  'packages/kit/src/flows.rs': [
    'struct Flows {',
    '    limits: crate::graph::Limits,',
    '}',
    '',
    'fn walk() {',
    '    crate::graph::reach();',
    '}',
    '',
  ].join('\n'),
  'packages/kit/src/lexicon.rs': '#[path = "lexicon_catalogue.rs"]\nmod catalogue;\n#[path = "lexicon_view.rs"]\nmod view;\n\nfn flag() {}\n',
  'packages/kit/src/lexicon_catalogue.rs': 'pub(crate) struct Catalogue;\n',
  'packages/kit/src/lexicon_view.rs': 'use super::catalogue::Catalogue;\nuse super::flag;\n',
};

describe('variance ask uses over the paths a Rust file names an item by', () => {
  it('counts a type and a call written through the crate path', async () => {
    checkout(KIT);
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const limits = await run(['ask', 'uses', '--name', 'Limits']);
    expect(limits.code).toBe(EXIT_CLEAN);
    expect(limits.out).toMatch(/^packages\/kit\/src\/flows\.rs:2\b/m);

    const reach = await run(['ask', 'uses', '--name', 'reach']);
    expect(reach.out).toMatch(/^packages\/kit\/src\/flows\.rs:6\b/m);
  });

  it('counts a `use super::` from a module `#[path]` puts beside the file that declares it', async () => {
    checkout(KIT);
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const { code, out } = await run(['ask', 'uses', '--name', 'Catalogue']);
    expect(code).toBe(EXIT_CLEAN);
    expect(out).toMatch(/^packages\/kit\/src\/lexicon_view\.rs:1\b/m);
  });

  it('lists the modules inside a module that import an item it does not make `pub`', async () => {
    checkout(KIT);
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const { code, out } = await run(['ask', 'uses', '--name', 'flag']);
    expect(code).toBe(EXIT_CLEAN);
    expect(out).toContain('`flag` [function] is declared, not exported, at packages/kit/src/lexicon.rs:6');
    expect(out).toMatch(/^packages\/kit\/src\/lexicon_view\.rs:2\b/m);
  });

  it('lists an item a module keeps beside another package\'s export of the same name', async () => {
    checkout({
      ...KIT,
      'packages/web/package.json': JSON.stringify({ name: '@acme/web', version: '1.0.0', main: './src/index.ts' }),
      'packages/web/src/index.ts': 'export function flag(): void {}\n',
    });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const { code, out } = await run(['ask', 'uses', '--name', 'flag']);
    expect(code).toBe(EXIT_CLEAN);
    expect(out).toContain('`flag` [function] is declared, not exported, at packages/kit/src/lexicon.rs:6');
    expect(out).toMatch(/^packages\/kit\/src\/lexicon_view\.rs:2\b/m);
  });

  it('counts the segment past a path\'s modules as its item, and no other segment that spells a name', async () => {
    checkout({
      ...KIT,
      'packages/kit/src/lib.rs': 'mod graph;\nmod flows;\nmod lexicon;\nmod map;\nmod journey;\n',
      'packages/kit/src/graph.rs': 'pub(crate) struct Limits;\n\npub(crate) fn reach() {}\n\nfn graph() {}\n',
      'packages/kit/src/map.rs': 'pub(crate) struct JourneyMap;\n\nfn new() {}\n',
      'packages/kit/src/journey.rs': 'fn open() {\n    let map = crate::map::JourneyMap::new();\n}\n',
    });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    // `graph` is the module in `crate::graph::reach()`, not the private `fn graph`.
    const graph = await run(['ask', 'uses', '--name', 'graph']);
    expect(graph.out).not.toMatch(/^packages\/kit\/src\/flows\.rs:/m);
    // `new` in `crate::map::JourneyMap::new()` is the type's, not the module's `fn new`.
    const made = await run(['ask', 'uses', '--name', 'new']);
    expect(made.out).not.toMatch(/^packages\/kit\/src\/journey\.rs:/m);
    const map = await run(['ask', 'uses', '--name', 'JourneyMap']);
    expect(map.out).toMatch(/^packages\/kit\/src\/journey\.rs:2\b/m);
  });

  it('counts no use of a name an inline module shares, when a path passes through the module', async () => {
    checkout({
      ...KIT,
      'packages/kit/src/lib.rs': 'mod graph;\nmod flows;\nmod lexicon;\nmod shapes;\nmod draw;\n',
      'packages/kit/src/shapes.rs': 'fn inner() {}\n\nmod inner {\n    pub(crate) struct Thing;\n}\n',
      'packages/kit/src/draw.rs': 'fn draw(thing: crate::shapes::inner::Thing) {}\n',
    });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    // `inner` is the module the path passes through, not the private `fn inner`.
    const inner = await run(['ask', 'uses', '--name', 'inner']);
    expect(inner.out).not.toMatch(/^packages\/kit\/src\/draw\.rs:/m);
  });

  it('lists a use of an item an inline module declares, through the path to its module', async () => {
    checkout({
      ...KIT,
      'packages/kit/src/lib.rs': 'mod graph;\nmod flows;\nmod lexicon;\nmod shapes;\nmod draw;\n',
      'packages/kit/src/shapes.rs': 'mod inner {\n    pub(crate) struct Thing;\n}\n',
      'packages/kit/src/draw.rs': 'fn draw(thing: crate::shapes::inner::Thing) {}\n',
    });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const { code, out } = await run(['ask', 'uses', '--name', 'Thing']);
    expect(code).toBe(EXIT_CLEAN);
    expect(out).toMatch(/^packages\/kit\/src\/draw\.rs:1\b/m);
  });

  it('credits a private item asked by its module path with no import of the public item beside it', async () => {
    checkout({
      'packages/kit/Cargo.toml': KIT['packages/kit/Cargo.toml'],
      'packages/kit/src/lib.rs': 'pub mod inner {\n    fn hidden() {}\n}\npub fn hidden() {}\n',
      'packages/kit/tests/imp.rs': 'use kit::hidden;\n\nfn runs() {\n    hidden();\n}\n',
    });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const asked = await run(['ask', 'uses', '--name', 'inner::hidden']);
    expect(asked.code).toBe(EXIT_CLEAN);
    expect(asked.out).toContain('`inner::hidden` [function] is declared, not exported, at packages/kit/src/lib.rs:2');
    expect(asked.out).not.toContain('packages/kit/tests/imp.rs');
    const consumer = await run(['ask', 'uses', '--name', 'inner::hidden', '--consumer', 'packages/kit/tests/imp.rs']);
    expect(consumer.out).toContain('No indexed line of packages/kit/tests/imp.rs names `inner::hidden`');
  });

  it('says a use may be of the other item its file declares under the name', async () => {
    checkout({
      'packages/kit/Cargo.toml': KIT['packages/kit/Cargo.toml'],
      'packages/kit/src/lib.rs': 'pub mod inner {\n    pub fn twice() {}\n}\npub fn twice() {}\n',
      'packages/kit/tests/imp.rs': 'use kit::twice;\n\nfn runs() {\n    twice();\n}\n',
    });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const caveat = 'packages/kit/src/lib.rs:4 gives another item the name `twice`, and uses are matched by file and name';
    expect((await run(['ask', 'uses', '--name', 'inner::twice'])).out).toContain(caveat);
    expect((await run(['ask', 'uses', '--name', 'inner::twice', '--consumer', 'packages/kit/tests/imp.rs'])).out).toContain(caveat);
  });

  it.each([
    ['pub use inner::plain;', 'src/lib.rs', 'kit::plain'],
    ['pub use crate::shapes::inner::plain;', 'src/shapes.rs', 'kit::shapes::plain'],
  ])('says nothing of another item when the file only re-exports the one asked about, by `%s` in %s', async (line, file, path) => {
    checkout({
      'packages/kit/Cargo.toml': KIT['packages/kit/Cargo.toml'],
      'packages/kit/src/lib.rs': 'pub mod shapes;\n',
      [`packages/kit/${file}`]: `${line}\npub mod inner {\n    pub fn plain() {}\n}\n`,
      'packages/kit/tests/imp.rs': `use ${path};\n\nfn runs() {\n    plain();\n}\n`,
    });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const { out } = await run(['ask', 'uses', '--name', 'inner::plain']);
    expect(out).toMatch(/^packages\/kit\/tests\/imp\.rs:1\b/m);
    expect(out).not.toContain('gives another item the name');
  });

  it('says which uses of an item its module exports it did not read, when it lists no import', async () => {
    checkout({
      'packages/kit/Cargo.toml': KIT['packages/kit/Cargo.toml'],
      'packages/kit/src/lib.rs': 'pub mod inner {\n    pub fn plain() {}\n}\n\nuse inner::plain;\n\nfn run() {\n    plain();\n}\n',
    });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const { out } = await run(['ask', 'uses', '--name', 'inner::plain']);
    expect(out).toContain('No import of it in another Rust file was read. Uses of `inner::plain` in packages/kit/src/lib.rs itself or by a glob import are not read.');
    expect(out).not.toContain('imports it');
  });

  it('says that a path outside a `use` line is not read for an item two modules deep, and lists no import of its last name for a private one', async () => {
    checkout({
      'packages/kit/Cargo.toml': KIT['packages/kit/Cargo.toml'],
      'packages/kit/src/lib.rs': 'mod user;\npub mod inner {\n    pub mod deep {\n        pub fn onlypath() {}\n    }\n}\nmod shut {\n    pub fn shy() {}\n}\n',
      'packages/kit/src/user.rs': 'use crate::shut::shy;\n\nfn runs() {\n    shy();\n    crate::inner::deep::onlypath();\n}\n',
    });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    expect((await run(['ask', 'uses', '--name', 'inner::deep::onlypath'])).out).toContain('Uses of `inner::deep::onlypath` in packages/kit/src/lib.rs itself, by a path outside a `use` line or by a glob import are not read.');
    expect((await run(['ask', 'uses', '--name', 'shut::shy'])).out).not.toMatch(/^packages\/kit\/src\/user\.rs:1\b/m);
  });

  it.each([
    ['pub use add::add;', 'src/add.rs'],
    ['pub use add::*;', 'src/add.rs'],
    ['pub fn add(x: i32) -> i32 {\n    x + 1\n}', 'src/lib.rs'],
  ])('answers for the function, not the module beside it, under a crate root with `pub mod add` and `%s`', async (line, declares) => {
    checkout({
      'Cargo.toml': '[package]\nname = "tiny"\nversion = "0.1.0"\nedition = "2021"\n',
      'src/lib.rs': `pub mod add;\n${line}\n`,
      'src/add.rs': declares === 'src/add.rs' ? 'pub fn add(x: i32) -> i32 {\n    x + 1\n}\n' : 'pub fn helper() {}\n',
      'tests/imported.rs': 'use tiny::add;\n\n#[test]\nfn adds() {\n    let got = add(1);\n    assert_eq!(got, 2);\n}\n',
    });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const { code, out } = await run(['ask', 'uses', '--name', 'add', '--consumer', 'tests/imported.rs']);
    expect(code).toBe(EXIT_CLEAN);
    expect(out).toContain(`\`add\` from ${declares}:`);
    expect(out).toContain('let got = add(1);');
  });
});
