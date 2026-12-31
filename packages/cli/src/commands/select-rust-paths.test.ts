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

  it('leaves out a test whose own module has the crate\'s name, also where `use super::*` brings it in', async () => {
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
        'mod inner {',
        '    use super::*;',
        '',
        '    #[test]',
        '    fn names_its_own() {',
        '        let got = tiny::a::a(1);',
        '        assert_eq!(got, 1);',
        '    }',
        '}',
        '',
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
});
