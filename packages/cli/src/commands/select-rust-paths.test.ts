import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EXIT_CLEAN } from '../exit.js';
import { run } from './ask-packages.fixture.js';
import { committedCheckout } from './committed-checkout.fixture.js';

// The fixtures have no mainline, which a CI run refuses to do without.
vi.mock('ci-info', () => ({ isCI: false }));

/**
 * `variance select` over a Rust crate no run has recorded, so imports choose.
 * A test under `tests/` is a crate of its own, and it may name the crate it
 * tests by a whole path, `tiny::a::a(1)`, with no `use` above it.
 */

const CRATE = {
  'variance.config.json': JSON.stringify({ suites: { unit: { kind: 'unit' } } }),
  'Cargo.toml': '[package]\nname = "tiny"\nversion = "0.1.0"\nedition = "2021"\n',
  'src/lib.rs': 'pub mod a;\npub mod b;\n',
  'src/a.rs': 'pub fn a(x: i32) -> i32 {\n    x + 1\n}\n',
  'src/b.rs': 'pub fn b(x: i32) -> i32 {\n    x + 2\n}\n',
  'tests/b.rs': '#[test]\nfn b() {\n    let got = tiny::b::b(1);\n    assert_eq!(got, 3);\n}\n',
};

/** A test file whose one test holds `body`, after `head`. */
const testing = (body: string, head = ''): string => `${head}#[test]\nfn names_it() {\n    ${body}\n}\n`;

describe('variance select over the paths a Rust test names a crate by', () => {
  const cwd = process.cwd();
  const made: string[] = [];

  beforeEach(() => {
    const cache = mkdtempSync(join(tmpdir(), 'va-select-rust-cache-'));
    made.push(cache);
    vi.stubEnv('VARIANCE_AUTHORITY_CACHE', cache);
  });

  afterEach(() => {
    process.chdir(cwd);
    vi.unstubAllEnvs();
    for (const path of made.splice(0)) rmSync(path, { recursive: true, force: true });
  });

  /** The test files `select` leaves out after `edited` gains a line, over a checkout of `files`. */
  async function leftOutAfter(files: Readonly<Record<string, string>>, edited: string): Promise<string[]> {
    const root = await committedCheckout('va-select-rust-', files);
    made.push(root);
    process.chdir(root);
    writeFileSync(join(root, edited), `${files[edited]!}\npub fn more() {}\n`);
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);
    const { code, out } = await run(['select', '--suite', 'unit', '--since', 'main']);
    expect(code).toBe(EXIT_CLEAN);
    return out.split('\n').filter((line) => line !== '');
  }

  it.each([
    ['a call', testing('let got = tiny::a::a(1);\n    assert_eq!(got, 2);')],
    ['a macro argument', testing('assert_eq!(tiny::a::a(1), 2);')],
    ['a call under `extern crate`', testing('let got = tiny::a::a(1);\n    assert_eq!(got, 2);', 'extern crate tiny;\n\n')],
    ['a call under `extern crate … as`', testing('let got = small::a::a(1);\n    assert_eq!(got, 2);', 'extern crate tiny as small;\n\n')],
  ])('keeps the test that names the changed module in %s, and leaves out the one that names another', async (_, source) => {
    const left = await leftOutAfter({ ...CRATE, 'tests/a.rs': source }, 'src/a.rs');

    expect(left).not.toContain('tests/a.rs');
    expect(left).toContain('tests/b.rs');
  });

  it('keeps a test that calls a macro the crate exports by its path, as it keeps one that imports it', async () => {
    const files = {
      ...CRATE,
      'src/lib.rs': '#[macro_use]\nmod macros;\npub mod b;\n',
      'src/macros.rs': '#[macro_export]\nmacro_rules! twice {\n    ($x:expr) => {\n        $x * 2\n    };\n}\n',
      'tests/imported.rs': testing('assert_eq!(twice!(2), 4);', 'use tiny::twice;\n\n'),
      'tests/called.rs': testing('let got = tiny::twice!(2);\n    assert_eq!(got, 4);'),
      'tests/argument.rs': testing('assert_eq!(tiny::twice!(2), 4);'),
    };

    expect(await leftOutAfter(files, 'src/macros.rs')).toEqual(['tests/b.rs']);
  });

  it('keeps a test that called a function before the changed module had it, on an index made before it did', async () => {
    const root = await committedCheckout('va-select-rust-', { ...CRATE, 'tests/early.rs': testing('let got = tiny::a::extra();\n    assert_eq!(got, 2);') });
    made.push(root);
    process.chdir(root);
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);
    writeFileSync(join(root, 'src/a.rs'), `${CRATE['src/a.rs']}pub fn extra() -> i32 {\n    2\n}\n`);
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const { out } = await run(['select', '--suite', 'unit', '--since', 'main']);
    expect(out.split('\n').filter((line) => line !== '')).toEqual(['tests/b.rs']);
    expect((await run(['ask', 'uses', '--name', 'extra'])).out).toContain('tests/early.rs:3');
  });

  it.each(['str', 'default', 'union', 'gen'])('keeps a test whose macro argument names the changed module `%s`, a word Rust also reads as its own', async (word) => {
    const left = await leftOutAfter({
      ...CRATE,
      'src/lib.rs': `pub mod ${word};\npub mod b;\n`,
      [`src/${word}.rs`]: 'pub fn len(x: i32) -> i32 {\n    x\n}\n',
      'tests/a.rs': testing(`assert_eq!(tiny::${word}::len(1), 1);`),
    }, `src/${word}.rs`);

    expect(left).not.toContain('tests/a.rs');
    expect(left).toContain('tests/b.rs');
  });

  it.each([
    ['r#gen', 'r#gen'],
    ['gen', 'r#gen'],
    ['r#gen', 'gen'],
  ])('keeps every test that names the changed module, declared `mod %s` and named `%s`', async (declared, named) => {
    const files = {
      ...CRATE,
      'src/lib.rs': `pub mod ${declared};\npub mod b;\n`,
      'src/gen.rs': 'pub fn a(x: i32) -> i32 {\n    x + 1\n}\n',
      'tests/imported.rs': testing('let got = a(1);\n    assert_eq!(got, 2);', `use tiny::${named}::a;\n\n`),
      'tests/called.rs': testing(`let got = tiny::${named}::a(1);\n    assert_eq!(got, 2);`),
      'tests/argument.rs': testing(`assert_eq!(tiny::${named}::a(1), 2);`),
      'tests/renamed.rs': testing('let got = made::a(1);\n    assert_eq!(got, 2);', `use tiny::${named} as made;\n\n`),
    };

    expect(await leftOutAfter(files, 'src/gen.rs')).toEqual(['tests/b.rs']);
  });

  it('keeps every test that names the changed crate or its item by a word of the language', async () => {
    const files = {
      ...CRATE,
      'Cargo.toml': CRATE['Cargo.toml'].replace('tiny', 'gen'),
      'src/a.rs': 'pub fn r#match(x: i32) -> i32 {\n    x + 1\n}\n',
      'tests/b.rs': CRATE['tests/b.rs'].replace('tiny', 'r#gen'),
      'tests/imported.rs': testing('let got = r#match(1);\n    assert_eq!(got, 2);', 'use r#gen::a::r#match;\n\n'),
      'tests/called.rs': testing('let got = r#gen::a::r#match(1);\n    assert_eq!(got, 2);'),
      'tests/extern.rs': testing('let got = r#try::a::r#match(1);\n    assert_eq!(got, 2);', 'extern crate r#gen as r#try;\n\n'),
    };

    expect(await leftOutAfter(files, 'src/a.rs')).toEqual(['tests/b.rs']);
  });

  const macro = (body: string): string => `macro_rules! check {\n    ($n:expr) => {\n        ${body}\n    };\n}\n\n`;

  it.each([
    ['the body of its own macro', testing('check!(1);', macro('assert_eq!(tiny::a::a($n), $n + 1)'))],
    ['the body of its own macro, from a leading `::`', testing('check!(1);', macro('assert_eq!(::tiny::a::a($n), $n + 1)'))],
    ['a call, from a leading `::`', testing('let got = ::tiny::a::a(1);\n    assert_eq!(got, 2);')],
    ['a type, from a leading `::`', testing('let got: Option<::tiny::a::A> = None;\n    assert!(got.is_none());')],
    ['a macro argument, from a leading `::`', testing('assert_eq!(::tiny::a::a(1), 2);')],
  ])('keeps the test that names the changed module in %s, and leaves out the one that names another so', async (_, source) => {
    const files = { ...CRATE, 'src/a.rs': `${CRATE['src/a.rs']}pub struct A;\n`, 'tests/a.rs': source, 'tests/other.rs': source.replaceAll('tiny::a::', 'tiny::b::') };

    expect(await leftOutAfter(files, 'src/a.rs')).toEqual(['tests/b.rs', 'tests/other.rs']);
  });

  it('keeps the test that names the changed module by the crate\'s new name, from a leading `::`', async () => {
    const source = (module: string): string => testing('assert!(true);', `extern crate tiny as small;\n\nuse ::small::${module};\n\n`);

    expect(await leftOutAfter({ ...CRATE, 'tests/a.rs': source('a::a'), 'tests/other.rs': source('b::b') }, 'src/a.rs')).toEqual(['tests/b.rs', 'tests/other.rs']);
  });

  it('keeps the test whose inline module names the changed module by the crate\'s new name', async () => {
    const source = (module: string): string => `extern crate tiny as small;\n\nmod inner {\n    #[test]\n    fn works() {\n        assert_eq!(::small::${module}(1), 2);\n    }\n}\n`;

    expect(await leftOutAfter({ ...CRATE, 'tests/a.rs': source('a::a'), 'tests/other.rs': source('b::b') }, 'src/a.rs')).toEqual(['tests/b.rs', 'tests/other.rs']);
  });

  it.each([
    ['a call', testing('let got = ::tiny::a::a(1);\n    assert_eq!(got, 2);')],
    ['a macro argument', testing('assert_eq!(::tiny::a::a(1), 2);')],
    ['a `use`', testing('assert_eq!(a(1), 2);', 'use ::tiny::a::a;\n\n')],
    ['a `use` of a list', testing('assert_eq!(a(1), 2);', 'use ::{tiny::a::a};\n\n')],
  ])('keeps the test whose own module has the crate\'s name, and names the crate by a leading `::` in %s', async (_, source) => {
    const own = 'mod tiny {\n    pub fn own() {}\n}\n\n';

    expect(await leftOutAfter({ ...CRATE, 'tests/a.rs': `${own}${source}` }, 'src/a.rs')).toEqual(['tests/b.rs']);
  });

  it('leaves out a test whose own module has the crate\'s name', async () => {
    const left = await leftOutAfter({
      ...CRATE,
      'tests/own.rs': [
        'mod tiny {',
        '    pub mod a {',
        '        pub fn a(x: i32) -> i32 {',
        '            x',
        '        }',
        '    }',
        '}',
        '',
        testing('let got = tiny::a::a(1);\n    assert_eq!(got, 1);'),
      ].join('\n'),
    }, 'src/a.rs');

    expect(left).toContain('tests/own.rs');
  });

  it('keeps the test of a crate that names the changed module of another crate of the workspace', async () => {
    const left = await leftOutAfter({
      'variance.config.json': CRATE['variance.config.json'],
      'Cargo.toml': '[workspace]\nmembers = ["app", "core"]\nresolver = "2"\n',
      'core/Cargo.toml': '[package]\nname = "ws-core"\nversion = "0.1.0"\nedition = "2021"\n',
      'core/src/lib.rs': 'pub mod price;\npub mod tax;\n',
      'core/src/price.rs': 'pub fn total(x: i32) -> i32 {\n    x\n}\n',
      'core/src/tax.rs': 'pub fn tax(x: i32) -> i32 {\n    x\n}\n',
      'core/tests/tax.rs': testing('let got = ws_core::tax::tax(1);\n    assert_eq!(got, 1);'),
      'app/Cargo.toml': '[package]\nname = "app"\nversion = "0.1.0"\nedition = "2021"\n\n[dependencies]\nws-core = { path = "../core" }\n',
      'app/src/lib.rs': 'pub fn bill(x: i32) -> i32 {\n    ws_core::price::total(x)\n}\n',
      'app/tests/bill.rs': testing('let got = bill(1);\n    assert_eq!(got, 1);', 'use app::bill;\n\n'),
    }, 'core/src/price.rs');

    expect(left).not.toContain('app/tests/bill.rs');
    expect(left).toContain('core/tests/tax.rs');
  });

  it('keeps a test that calls what the crate root re-exports, as it keeps one that imports it', async () => {
    const files = { ...CRATE, 'src/lib.rs': 'mod a;\npub mod b;\npub use a::a as add;\n' };
    const imported = await leftOutAfter({ ...files, 'tests/a.rs': testing('let got = add(1);\n    assert_eq!(got, 2);', 'use tiny::add;\n\n') }, 'src/a.rs');
    const named = await leftOutAfter({ ...files, 'tests/a.rs': testing('let got = tiny::add(1);\n    assert_eq!(got, 2);') }, 'src/a.rs');

    expect(imported).not.toContain('tests/a.rs');
    expect(named).toEqual(imported);
  });

  /** Three tests that take `add` from the crate's root: by a `use`, a call and a macro argument. */
  const ADDS = {
    'tests/imported.rs': testing('let got = add(1);\n    assert_eq!(got, 2);', 'use tiny::add;\n\n'),
    'tests/called.rs': testing('let got = tiny::add(1);\n    assert_eq!(got, 2);'),
    'tests/argument.rs': testing('assert_eq!(tiny::add(1), 2);'),
  };

  it.each(['add::add', 'add::plus as add', 'add::*'])('keeps the tests that take `add` from a crate root with `mod add` and `pub use %s`', async (taken) => {
    const files = {
      ...CRATE,
      ...ADDS,
      'src/lib.rs': `mod add;\npub mod b;\npub use ${taken};\n`,
      'src/add.rs': `pub fn ${taken.includes('plus') ? 'plus' : 'add'}(x: i32) -> i32 {\n    x + 1\n}\n`,
    };

    expect(await leftOutAfter(files, 'src/add.rs')).toEqual(['tests/b.rs']);
    // The root's own line says what the name means, so an edit there reaches them too.
    expect(await leftOutAfter(files, 'src/lib.rs')).toEqual(['tests/b.rs']);
  });

  it('keeps the tests that take a name from a crate root which re-exports it from another module than its namesake', async () => {
    const files = {
      ...CRATE,
      ...ADDS,
      'src/lib.rs': 'mod add;\npub mod b;\nmod front;\nmod sum;\npub use front::add;\n',
      'src/add.rs': 'pub fn helper() {}\n',
      'src/front.rs': 'pub use crate::sum::add;\n',
      'src/sum.rs': 'pub fn add(x: i32) -> i32 {\n    x + 1\n}\n',
    };

    expect(await leftOutAfter(files, 'src/sum.rs')).toEqual(['tests/b.rs']);
  });

  const SUM = 'pub fn add(x: i32) -> i32 {\n    x + 1\n}\n';
  /** The function `add` a macro call makes, which the index does not show. */
  const MADE = `macro_rules! made {\n    ($name:ident) => {\n        ${SUM.replace('add', '$name').trimEnd()}\n    };\n}\nmade!(add);\n`;
  const HELPER = 'pub fn helper() {}\n';

  it.each([['super::*'], ['crate::*']])('keeps the tests that take a name from a module with `mod add` and `pub use %s`, whose parent has it from another file', async (star) => {
    const left = await leftOutAfter({
      ...CRATE,
      'src/lib.rs': 'pub mod api;\npub mod b;\nmod sum;\npub use sum::add;\n',
      'src/api.rs': `mod add;\npub use ${star};\n`,
      'src/api/add.rs': HELPER,
      'src/sum.rs': SUM,
      'tests/called.rs': testing('let got = tiny::api::add(1);\n    assert_eq!(got, 2);'),
      'tests/imported.rs': testing('let got = add(1);\n    assert_eq!(got, 2);', 'use tiny::api::add;\n\n'),
    }, 'src/sum.rs');

    expect(left).toEqual(['tests/b.rs']);
  });

  it('keeps the test that takes a name a crate re-exports whole from another crate of the workspace, beside a module of that name', async () => {
    const left = await leftOutAfter({
      'variance.config.json': CRATE['variance.config.json'],
      'Cargo.toml': '[workspace]\nmembers = ["app", "kit"]\nresolver = "2"\n',
      'kit/Cargo.toml': '[package]\nname = "kit"\nversion = "0.1.0"\nedition = "2021"\n',
      'kit/src/lib.rs': SUM,
      'app/Cargo.toml': '[package]\nname = "app"\nversion = "0.1.0"\nedition = "2021"\n\n[dependencies]\nkit = { path = "../kit" }\n',
      'app/src/lib.rs': 'mod add;\npub mod b;\npub use kit::*;\n',
      'app/src/add.rs': HELPER,
      'app/src/b.rs': CRATE['src/b.rs'],
      'app/tests/add.rs': testing('let got = app::add(1);\n    assert_eq!(got, 2);'),
      'app/tests/b.rs': testing('let got = app::b::b(1);\n    assert_eq!(got, 3);'),
    }, 'kit/src/lib.rs');

    expect(left).toEqual(['app/tests/b.rs']);
  });

  it('keeps the tests that take a function the crate root declares beside a module of its name', async () => {
    const files = {
      ...CRATE,
      ...ADDS,
      'src/lib.rs': `pub mod add;\npub mod b;\n${SUM}`,
      'src/add.rs': HELPER,
    };

    expect(await leftOutAfter(files, 'src/lib.rs')).toEqual(['tests/b.rs']);
    expect(await leftOutAfter(files, 'src/add.rs')).not.toContain('tests/imported.rs');
  });

  it.each([
    ['tiny::api::b::b(1)', { 'src/lib.rs': 'pub mod api {\n    pub mod add;\n    pub mod b;\n}\n', 'src/api/add.rs': SUM, 'src/api/b.rs': CRATE['src/b.rs'] }, 'src/api/add.rs'],
    ['tiny::add::helper()', { 'src/lib.rs': 'pub mod add;\npub mod b;\npub use add::add;\n', 'src/add.rs': `${SUM}${HELPER}` }, 'src/b.rs'],
  ])('leaves out a test that only passes through a module, calling `%s`, when another module changes', async (call, files, edited) => {
    const left = await leftOutAfter({ ...CRATE, ...files, 'tests/passing.rs': testing(`let _ = ${call};`) }, edited);

    expect(left).toContain('tests/passing.rs');
  });

  it('leaves out a test that takes all of a module when a function of its name beside it changes', async () => {
    const left = await leftOutAfter({
      ...CRATE,
      'src/lib.rs': `pub mod add;\npub mod b;\n${SUM}`,
      'src/add.rs': HELPER,
      'tests/whole.rs': testing('let _ = helper();', 'use tiny::add::*;\n\n'),
    }, 'src/lib.rs');

    expect(left).toContain('tests/whole.rs');
  });

  it.each([
    ['declares it', { 'src/lib.rs': `pub mod add;\npub mod b;\n${SUM}` }],
    ['re-exports it', { 'src/lib.rs': 'pub mod add;\npub mod b;\nmod sum;\npub use sum::add;\n', 'src/sum.rs': SUM }],
  ])('keeps a test that takes all of a module and calls the function of its name beside it, when the root %s', async (_, files) => {
    const left = await leftOutAfter({
      ...CRATE,
      ...files,
      'src/add.rs': HELPER,
      'tests/both.rs': testing('helper();\n    let got = tiny::add(1);\n    assert_eq!(got, 2);', 'use tiny::add::*;\n\n'),
    }, 'src/lib.rs');

    expect(left).toEqual(['tests/b.rs']);
  });

  it('keeps a test that takes through a star what it would be kept for taking from the module itself', async () => {
    const files = {
      ...CRATE,
      'src/lib.rs': 'mod add;\npub mod b;\nmod front;\npub mod hub;\npub use hub::*;\n',
      'src/add.rs': HELPER,
      'src/hub.rs': 'mod add;\npub use crate::front::add;\n',
      'src/hub/add.rs': HELPER,
      'src/front.rs': `mod add;\n${MADE}`,
      'src/front/add.rs': HELPER,
      'tests/direct.rs': testing('let got = tiny::hub::add(1);\n    assert_eq!(got, 2);'),
      'tests/star.rs': testing('let got = tiny::add(1);\n    assert_eq!(got, 2);'),
    };

    expect(await leftOutAfter(files, 'src/hub.rs')).toEqual(['tests/b.rs']);
  });

  it('keeps the tests that take a function a star brings through a re-exported module, beside a module of its name', async () => {
    const files = {
      ...CRATE,
      'src/lib.rs': 'mod add;\npub mod b;\nmod inner;\npub use inner::api::*;\n',
      'src/add.rs': HELPER,
      'src/inner.rs': 'mod deep;\npub use deep::api;\n',
      'src/inner/deep.rs': 'pub mod api;\n',
      'src/inner/deep/api.rs': SUM,
      'tests/called.rs': testing('let got = tiny::add(1);\n    assert_eq!(got, 2);'),
      'tests/imported.rs': testing('let got = add(1);\n    assert_eq!(got, 2);', 'use tiny::add;\n\n'),
    };

    expect(await leftOutAfter(files, 'src/inner/deep/api.rs')).toEqual(['tests/b.rs']);
  });

  it.each(['use tiny::add;', 'use tiny::add::*;'])('keeps a test that has `%s` and calls a function of that name, which the index does not show', async (use) => {
    const left = await leftOutAfter({
      ...CRATE,
      'src/lib.rs': `pub mod add;\npub mod b;\n${MADE}`,
      'src/add.rs': HELPER,
      'tests/both.rs': testing('let got = tiny::add(1);\n    assert_eq!(got, 2);', `${use}\n\n`),
    }, 'src/lib.rs');

    expect(left).toEqual(['tests/b.rs']);
  });

  it.each([
    ['a macro call makes in a module a `pub use` takes whole', 'tiny::add', 'mod add;\npub mod b;\nmod sum;\npub use sum::*;\n', 'src/sum.rs'],
    ['a macro call makes in the root', 'tiny::add', `mod add;\npub mod b;\n${MADE}`, 'src/lib.rs'],
    ['an inline module passes on', 'tiny::add', `mod add;\npub mod b;\nmod inner {\n    ${SUM.replaceAll('\n', '\n    ').trimEnd()}\n}\npub use inner::*;\n`, 'src/lib.rs'],
    ['an inline module declares beside a module of its own', 'tiny::api::add', `pub mod b;\npub mod api {\n    mod add;\n    ${SUM.replaceAll('\n', '\n    ').trimEnd()}\n}\n`, 'src/lib.rs'],
  ])('keeps a test that calls a function %s, which the index does not show', async (_, path, root, changed) => {
    const files = {
      ...CRATE,
      'src/lib.rs': root,
      'src/add.rs': HELPER,
      'src/api/add.rs': HELPER,
      'src/sum.rs': MADE,
      'tests/called.rs': testing(`let got = ${path}(1);\n    assert_eq!(got, 2);`),
    };

    expect(await leftOutAfter(files, changed)).toEqual(['tests/b.rs']);
  });

  it('keeps the tests that take a function a macro call makes, which a `pub use` names beside a module of its name', async () => {
    const files = {
      ...CRATE,
      ...ADDS,
      'src/lib.rs': 'mod add;\npub mod b;\nmod sum;\npub use sum::add;\n',
      'src/add.rs': HELPER,
      'src/sum.rs': MADE,
    };

    expect(await leftOutAfter(files, 'src/sum.rs')).toEqual(['tests/b.rs']);
  });

  it.each([
    ['tiny::b', 'mod a;\npub mod b;\npub use std::cmp::*;\n', 'src/b.rs'],
    ['tiny::api::b', 'mod a;\npub mod b;\npub mod api {\n    pub mod b;\n}\n', 'src/api/b.rs'],
  ])('leaves out a test that imports the module `%s` when another module of a root that shows no item of its name changes', async (path, lib, file) => {
    const left = await leftOutAfter({
      ...CRATE,
      'src/lib.rs': lib,
      [file]: CRATE['src/b.rs'],
      'tests/module.rs': testing('let got = b::b(1);\n    assert_eq!(got, 3);', `use ${path};\n\n`),
    }, 'src/a.rs');

    expect(left).toEqual(['tests/b.rs', 'tests/module.rs']);
  });
});
