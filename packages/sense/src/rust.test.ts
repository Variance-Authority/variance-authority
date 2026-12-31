import { describe, expect, it } from 'vitest';
import { native } from './addon.js';
import type { Read } from './read.js';

/**
 * The two certainties a Rust file offers, and the one it does not.
 *
 * `mod` declares a file and a missing one does not compile, so a `mod` that
 * resolves to nothing is a hole. `use` names an item, and which prefix of it is
 * a module is a fact about the disk rather than about the statement — so it is
 * guessed, and a `use` that finds nothing is an external crate rather than a
 * defect. Collapsing the two in either direction is the failure: every `use
 * std::fmt` becomes a missing file, or every deleted module becomes silence.
 */

describe('what a Rust file asks for', () => {
  it('declares a module as written fact and asks for an item as a guess', () => {
    const read = readRust('mod order;\nuse crate::read::Read;\n');
    const asked = new Map(read.requests.map((request) => [request.value, request]));

    expect(asked.get('self::order')?.guessed).toBeUndefined();
    expect(asked.get('crate::read::Read')?.guessed).toBe(true);
    // A `use` may import a module, so no segment of it has to be an item.
    expect(asked.get('crate::read::Read')?.item).toBeUndefined();
  });

  it('takes a declared module whole, as a namespace, and an item a `use` names by its name', () => {
    // `mod order;` imports no item `order`, though `order.rs` may declare one.
    const read = readRust('mod order;\nuse crate::order::order;\n');
    const taken = new Map(read.requests.map((request) => [request.value, request.bindings.map(({ imported, local }) => ({ imported, local }))]));

    expect(taken.get('self::order')).toEqual([{ imported: '*', local: 'order' }]);
    expect(taken.get('crate::order::order')).toEqual([{ imported: 'order', local: 'order' }]);
  });

  it('carries an inline module down to the files declared inside it', () => {
    // `mod b;` inside `mod a { … }` is the file `a/b.rs`, and the nesting is
    // the only thing that says so.
    const read = readRust('mod a {\n    mod b;\n}\n');

    expect(read.requests.map((request) => request.value)).toEqual(['self::a::b']);
  });

  it('takes the filename `#[path]` spells instead of the module name', () => {
    const read = readRust('#[path = "other/place.rs"]\nmod here;\n');

    expect(read.requests[0]?.value).toBe('other/place.rs');
    expect(read.requests[0]?.guessed).toBeUndefined();
  });

  it('reads `self` and `super` inside an inline module from that module, not from the file', () => {
    // In `foo.rs`, `super` inside `mod tests` is `foo` itself, and a glob of it
    // names the file it is written in, which is no edge.
    const read = readRust('mod tests {\n    use super::*;\n    use super::helper;\n    use self::fixture::Fixture;\n    use crate::bar::Bar;\n}\n');

    expect(read.requests.map((request) => request.value))
      .toEqual(['self::helper', 'self::tests::fixture::Fixture', 'crate::bar::Bar']);
  });

  it('climbs nested inline modules one `super` at a time, and past them to the file\'s parent', () => {
    const read = readRust(
      'mod a {\n    mod b {\n        use super::c::C;\n        use super::super::d::D;\n        use super::super::super::sibling::S;\n    }\n}\n',
    );

    expect(read.requests.map((request) => request.value))
      .toEqual(['self::a::c::C', 'self::d::D', 'super::sibling::S']);
  });

  it('reads a `#[path]` inside an inline module as a file of that module', () => {
    // The Rust Reference: inside `mod inline { … }` the path starts at the
    // inline module's directory. The reader names the module, and leaves which
    // directory it has to the resolver.
    const inside = '#[path = "elsewhere.rs"]\nmod beside;\nmod inline {\n    #[path = "other.rs"]\n    mod inner;\n    mod deeper {\n        #[path = "../up.rs"]\n        mod up;\n    }\n}\n';

    expect(readRust(inside).requests.map((request) => request.value))
      .toEqual(['elsewhere.rs', 'self::inline/other.rs', 'self::inline::deeper/../up.rs']);
  });

  // The Reference's table: `#[path = "foo"] mod inline { mod inner; }` in
  // `a/b.rs` puts `inner` at `a/b/foo/inner.rs`. The reader carries the inline
  // module's name as the directory, so it asks for `a/b/inline/inner.rs`.
  it.todo('reads the directory a `#[path]` on an inline module gives the modules declared inside it — needs the reader to carry a directory path beside the module path');

  it('re-exports only what a `pub use` at the top of the file publishes', () => {
    // `pub use` inside `mod inner` publishes `inner::B`, not a `B` of the file.
    const read = readRust('pub use crate::a::A;\nmod inner {\n    pub use crate::b::B;\n}\n');

    expect((read.exports ?? []).map((entry) => entry.exported)).toEqual(['A']);
  });

  it('keeps the written request when a guess names the same module', () => {
    const read = readRust('use self::order::Sort;\nmod order;\n');
    const asked = read.requests.filter((request) => request.value === 'self::order');

    // One file, one request, and the one that can be a hole is the one kept.
    expect(asked).toHaveLength(1);
    expect(asked[0]?.guessed).toBeUndefined();
  });

  it('reads `self` in a list as the module, not as a name inside it', () => {
    const read = readRust('use crate::git::{self, Oid};\n');

    expect(read.requests.map((request) => request.value))
      .toEqual(['crate::git', 'crate::git::Oid']);
  });

  it('publishes what is `pub`, and re-exports what is `pub use`', () => {
    const read = readRust('pub struct Lens;\nstruct Hidden;\npub use crate::read::Read;\n');
    const exported = new Map((read.exports ?? []).map((entry) => [entry.exported, entry]));

    expect([...exported.keys()]).toEqual(['Lens', 'Read']);
    expect(exported.get('Read')?.from).toBe('crate::read::Read');
  });

  it('re-exports every name of a module by a `pub use` that ends in `*`, and the module by one that does not', () => {
    const read = readRust('mod a;\npub use a::*;\npub use a;\n');

    expect(read.exports).toEqual([
      expect.objectContaining({ from: 'self::a', imported: '*' }),
      expect.objectContaining({ from: 'self::a', imported: 'a', exported: 'a' }),
    ]);
    expect(read.exports?.[0]).not.toHaveProperty('exported');
  });

  it('marks what a longer path passes through, and not a path written whole', () => {
    const read = readRust('fn f() {\n    crate::a::b();\n    crate::a();\n    crate::c::d();\n}\n');

    expect(read.requests.map(({ value, prefix }) => [value, prefix ?? false])).toEqual([
      ['crate::a', false],
      ['crate::a::b', false],
      ['crate::c', true],
      ['crate::c::d', false],
    ]);
  });

  it('asks for a path a `use` names and code calls once as each, in either order', () => {
    const asked = (source: string) => readRust(source).requests.map(({ value, item }) => [value, item ?? false]);
    const both = [['crate::a', false], ['crate::a', true]];

    expect(asked('use crate::a;\nfn f() {\n    crate::a();\n    crate::a();\n}\n')).toEqual(both);
    expect(asked('fn f() {\n    crate::a();\n}\nuse crate::a::*;\n')).toEqual(both);
    expect(asked('use crate::a;\nfn f() {\n    crate::a::b();\n}\n')).toEqual([['crate::a', false], ['crate::a::b', true]]);
  });

  it('publishes an item another file of its crate can name, and not one `pub(self)` keeps to its module', () => {
    const read = readRust(
      'pub(crate) fn shared() {}\npub(super) struct Up;\npub(in crate::a) const A: u8 = 1;\npub(self) fn kept() {}\npub(in self) fn held() {}\npub(self) use crate::b::C;\n',
    );

    expect((read.exports ?? []).map((entry) => entry.exported)).toEqual(['shared', 'Up', 'A']);
    expect(read.symbols?.filter(({ name }) => name === 'kept' || name === 'held').map(({ reach }) => reach)).toEqual(['module', 'module']);
  });

  it('says so when the parser stopped where a `use` could have been', () => {
    expect(readRust('use self::b::C;\n@ ~ !\n').unknown).toBe('did not parse cleanly as Rust, so what it imports may be incomplete.');
  });

  it('reads a file whose only error is inside a body, rather than marking it unknown', () => {
    const read = readRust('use self::b::C;\nfn held() { let ( ; }\n');

    expect(read.requests.map((request) => request.value)).toEqual(['self::b::C']);
    expect(read.unknown).toBeUndefined();
  });

  it('asks for an item a type or an expression names by a path from the crate, `self` or `super`', () => {
    const read = readRust([
      'struct Flows {',
      '    limits: crate::graph::Limits,',
      '    held: Vec<super::held::Held>,',
      '}',
      'fn walk() {',
      '    crate::harvest::reach_code();',
      '    let map = crate::map::JourneyMap::new();',
      '    std::mem::take(&mut 1);',
      '    Vec::<u8>::new();',
      '}',
      '',
    ].join('\n'));
    const taken = new Map(read.requests.map((request) => [request.value, request.bindings.map(({ imported }) => imported)]));

    expect(read.requests.every((request) => request.guessed === true && request.item === true)).toBe(true);
    expect(taken.get('crate::graph::Limits')).toEqual(['Limits']);
    expect(taken.get('super::held::Held')).toEqual(['Held']);
    expect(taken.get('crate::harvest::reach_code')).toEqual(['reach_code']);
    // Nothing in a path says which segment is the item, `JourneyMap` or its
    // `new`, so every prefix is asked for, each as the item it would name.
    expect(taken.get('crate::map')).toEqual(['map']);
    expect(taken.get('crate::map::JourneyMap')).toEqual(['JourneyMap']);
    expect(taken.get('crate::map::JourneyMap::new')).toEqual(['new']);
    // Which first names are crates of the repository is the module tree's answer.
    expect(taken.get('std::mem::take')).toEqual(['take']);
    expect(taken.has('std')).toBe(false);
  });

  const requested = (...lines: string[]): string[] => readRust([...lines, ''].join('\n')).requests.map((request) => request.value);

  it('asks for a path among a macro\'s arguments as for one in an expression', () => {
    expect(requested(
      'fn walk() {',
      '    assert_eq!(tiny::a::a(1), [crate::b::B { held: x.y, z: 1 }], "{}", super::c::<u8>(), tiny /* the crate */ ::f::g);',
      '    write!(out, ::tiny::d::d, <T as tiny::E>::e, Self::f, g);',
      '}',
    )).toEqual(['tiny::a', 'tiny::a::a', 'super::c', 'tiny::f', 'tiny::f::g', 'crate::b', 'crate::b::B', 'tiny::d', 'tiny::d::d', 'tiny::E']);
  });

  it('starts a path at the name a `use` or an `extern crate` binds, and at the file\'s own module before a crate', () => {
    expect(requested('extern crate tiny as small;', 'fn walk() { small::a(1); }')).toEqual(['tiny::a']);
    expect(requested('extern crate self as me;', 'fn walk() { me::a(1); }')).toEqual(['crate::a']);
    expect(requested('use std::mem;', 'fn walk() { mem::take(x); }')).toEqual(['std::mem', 'std::mem::take']);
    expect(requested('use log::log;', 'fn walk() { log::info(x); }')).toEqual(['log::log', 'log::info']);
    expect(requested('mod tiny;', 'fn walk() { tiny::a(1); }')).toEqual(['self::tiny', 'self::tiny::a']);
  });

  it('reads the items a macro call writes in the inline module they sit in', () => {
    expect(requested('tiny::cell! {', '    mod inner {', '        fn walk() { self::a::b(); }', '    }', '}'))
      .toEqual(['tiny::cell', 'self::inner', 'self::inner::a', 'self::inner::a::b']);
  });

  it('asks for a path through a module this file declares, or binds with a `use` from its crate', () => {
    const read = readRust([
      '#[path = "compact_records.rs"]',
      'mod records;',
      'use records::Records;',
      'use crate::journey_map;',
      'fn open(file: journey_map::JourneyMapFile) {}',
      '',
    ].join('\n'));
    const values = read.requests.map((request) => request.value);

    expect(values).toContain('self::records::Records');
    expect(values).toContain('crate::journey_map::JourneyMapFile');
    expect(values).not.toContain('records::Records');
  });

  it('keeps the `use` when a path in a body passes through the module it imports, written before it or after', () => {
    for (const lines of [
      ['fn walk() { crate::graph::reach(); }', 'use crate::graph;'],
      ['use crate::graph;', 'fn walk() { crate::graph::reach(); }'],
    ]) {
      const read = readRust([...lines, ''].join('\n'));
      const asked = read.requests.filter((request) => request.value === 'crate::graph');

      // The `use` imports the module, and the path's guess that `graph` is an
      // item is the request it replaces.
      expect(asked).toHaveLength(1);
      expect(asked[0]?.item).toBeUndefined();
    }
  });

  it('reads `super` and `self` inside an inline module from the module the file is', () => {
    // `mod tests { use super::helper; }` names the file's own `helper`, and
    // `super::super` past it is the file's parent module.
    const read = readRust('mod tests {\n    use super::helper;\n    use super::super::Up;\n    use self::inner::Deep;\n}\n');
    const values = read.requests.map((request) => request.value);

    expect(values).toEqual(['self::helper', 'super::Up', 'self::tests::inner::Deep']);
  });

  it('takes the `#[path]` above the attributes that sit between it and its `mod`', () => {
    const read = readRust('#[path = "lib_tests.rs"]\n#[cfg(test)]\nmod tests;\n');

    expect(read.requests[0]?.value).toBe('lib_tests.rs');
  });
});

describe('what a Rust file declares', () => {
  it('records every item, `pub` or not, with its signature and the doc above it, past its attributes, and one in an inline module on its module path', () => {
    const contents = [
      '/// Start again.',
      '/// In a process of its own.',
      '#[inline]',
      'fn relaunch(argv: &[String]) -> i32 {',
      '    0',
      '}',
      '',
      'pub struct Lens;',
      '',
      'const LIMIT: u32 = 5;',
      '',
      'mod inner {',
      '    fn hidden() {}',
      '}',
      '',
    ].join('\n');
    const read = readRust(contents);

    expect(spelled(contents, read)).toEqual([
      { name: 'relaunch', kind: 'function', line: 4, signature: 'fn relaunch(argv: &[String]) -> i32', doc: '/// Start again.\n/// In a process of its own.' },
      { name: 'Lens', kind: 'struct', line: 8, signature: 'pub struct Lens;', doc: undefined },
      { name: 'LIMIT', kind: 'const', line: 10, signature: 'const LIMIT: u32', doc: undefined },
      { name: 'inner', kind: 'module', line: 12, signature: 'mod inner', doc: undefined },
      { name: 'inner::hidden', kind: 'function', line: 13, signature: 'fn hidden()', doc: undefined },
    ]);
  });

  it('attaches the doc above an item across the plain comments between them, as rustdoc does', () => {
    const contents = '/// Start again.\n// TODO: say how.\n/* once */\n#[inline]\nfn relaunch() {}\n\n//! Not an item\'s doc.\nfn bare() {}\n';
    const read = readRust(contents);

    // A plain comment is not a token, so rustdoc never sees it between a doc
    // and its item. An inner doc documents the module around it, not `bare`.
    expect(spelled(contents, read).map(({ name, doc }) => ({ name, doc }))).toEqual([
      { name: 'relaunch', doc: '/// Start again.' },
      { name: 'bare', doc: undefined },
    ]);
  });

  it('declares what nested inline modules hold on the path through them, and leaves out who can name it when a private module holds a `pub` one', () => {
    const contents = 'pub mod a {\n    pub struct Open;\n    mod b {\n        /// Shown.\n        pub fn deep() {}\n        fn deeper() {}\n    }\n}\nmod tests {\n    use super::*;\n    fn fixture() {}\n    macro_rules! check {\n        () => {};\n    }\n}\n';
    const read = readRust(contents);

    // `pub` inside a private inline module reaches as far as the modules
    // around it let it, which the item alone does not say. `a::Open` is `pub`
    // all the way up, so another file names it on that path. A
    // `macro_rules!` has no module path: it is in scope by where it is written.
    expect(read.symbols?.map(({ name, kind, line, reach }) => ({ name, kind, line, reach }))).toEqual([
      { name: 'a', kind: 'module', line: 1, reach: 'module' },
      { name: 'a::Open', kind: 'struct', line: 2, reach: 'exported' },
      { name: 'a::b', kind: 'module', line: 3, reach: 'module' },
      { name: 'a::b::deep', kind: 'function', line: 5, reach: undefined },
      { name: 'a::b::deeper', kind: 'function', line: 6, reach: 'module' },
      { name: 'tests', kind: 'module', line: 9, reach: 'module' },
      { name: 'tests::fixture', kind: 'function', line: 11, reach: 'module' },
      { name: 'check', kind: 'macro', line: 12, reach: undefined },
    ]);
    expect(spelled(contents, read)[3]?.doc).toBe('/// Shown.');
  });

  it('leaves out who can name a nested item whose visibility stops at a module of the file', () => {
    const read = readRust([
      'pub mod a {',
      '    pub(crate) fn whole() {}',
      '    pub(in crate) fn spelled() {}',
      '    pub(super) fn parent() {}',
      '    pub(super) mod shut {',
      '        pub fn under() {}',
      '    }',
      '    pub mod b {',
      '        pub(in crate::a) fn within() {}',
      '    }',
      '}',
      'pub(super) mod beside {',
      '    pub fn open() {}',
      '}',
      '',
    ].join('\n'));
    expect(read.symbols?.filter(({ kind }) => kind === 'function').map(({ name, reach }) => ({ name, reach }))).toEqual([
      { name: 'a::whole', reach: 'exported' },
      { name: 'a::spelled', reach: 'exported' },
      { name: 'a::parent', reach: undefined },
      { name: 'a::shut::under', reach: undefined },
      { name: 'a::b::within', reach: undefined },
      { name: 'beside::open', reach: 'exported' },
    ]);
  });

  it('says an item is its module\'s, and records no reach for a `macro_rules!`, which no visibility governs', () => {
    const read = readRust('fn relaunch() {}\n\n#[macro_export]\nmacro_rules! again {\n    () => {};\n}\n');
    expect(read.symbols?.map(({ name, kind, reach }) => ({ name, kind, reach }))).toEqual([
      { name: 'relaunch', kind: 'function', reach: 'module' },
      { name: 'again', kind: 'macro', reach: undefined },
    ]);
  });

  it('records what napi and wasm-bindgen export to JavaScript, each under the name JavaScript reads it by', () => {
    const items = {
      'pub fn region_guards() {}': [
        ['#[napi]', 'napi', 'regionGuards'],
        ['#[napi(js_name = "guardMemory", catch_unwind)]', 'napi', 'guardMemory'],
        ['#[napi(ts_args_type = "a: (js_name: string) => void")]', 'napi', 'regionGuards'],
        ['#[napi_derive::napi]\n// Why.\n#[allow(dead_code)]', 'napi', 'regionGuards'],
        ['#[wasm_bindgen]', 'wasm-bindgen', 'region_guards'],
        ['#[wasm_bindgen(js_name = guards)]', 'wasm-bindgen', 'guards'],
        ['#[napi(namespace = "guards", js_name = "memory")]', 'napi', 'guards.memory'],
        ['#[napi(no_export)]'],
        ['#[napi(module_exports)]'],
        ['#[inline]'],
      ],
      'pub fn read_v8_at() {}': [['#[napi]', 'napi', 'readV8At']],
      'pub fn hashed() {}': [['#[napi(js_name = r#"hashName"#)]', 'napi', 'hashName'], ['#[napi(js_name = /* y */ "inner")]', 'napi', 'inner']],
      'pub fn add() {}': [
        ['#[wasm_bindgen(js_namespace = math)]', 'wasm-bindgen', 'math.add'],
        ['#[wasm_bindgen(js_name = plus, js_namespace = ["utils", "number"])]', 'wasm-bindgen', 'utils.number.plus'],
      ],
      'pub fn r#move() {}': [['#[wasm_bindgen]', 'wasm-bindgen', 'move']],
      'pub fn f32x4() {}': [['#[napi]', 'napi', 'f32X4']],
      'pub struct HTMLPage;': [['#[napi(object)]', 'napi', 'HtmlPage']],
      'pub enum HTMLKind {}': [['#[napi]', 'napi', 'HTMLKind']],
    };
    for (const [item, written] of Object.entries(items)) {
      for (const [attribute, through, name] of written) {
        const [symbol] = readRust(`${attribute}\n${item}\n`).symbols ?? [];
        expect(symbol?.jsExport, `${attribute} ${item}`).toEqual(through === undefined ? undefined : { through, name });
      }
    }
    const inModule = readRust('#[napi(js_name = "Forms")]\nmod forms {\n    #[napi]\n    pub fn size_of() {}\n}\nmod plain {\n    #[napi]\n    pub fn size_of() {}\n}\n').symbols;
    expect(inModule?.flatMap(({ jsExport }) => jsExport?.name ?? [])).toEqual(['Forms.sizeOf', 'sizeOf']);
    expect(readRust('#[wasm_bindgen(start, private)]\nfn init() {}\n').symbols?.[0]?.jsExport).toBeUndefined();
    expect(readRust('#[napi]\npub fn one() {}\npub fn two() {}\n').symbols?.[1]?.jsExport).toBeUndefined();
  });

  it('says a file that declares nothing was read for declarations, which a file it could not read was not', () => {
    const { symbols, harvested } = readRust('use crate::a::B;\n');
    expect({ symbols, harvested }).toEqual({ symbols: undefined, harvested: true });
  });
});

function spelled(contents: string, read: Read) {
  const cut = (span: { readonly start: number; readonly end: number } | undefined) => span && contents.slice(span.start, span.end);
  return (read.symbols ?? []).map(({ name, kind, line, signature, doc }) => ({ name, kind, line, signature: cut(signature), doc: cut(doc) }));
}

/** What the addon's Rust reader answers, which is the only reader there is. */
function readRust(contents: string): Read {
  const answer = native()?.readLanguage('rust', contents);
  if (answer == null) throw new Error('these tests read Rust through the native addon, built with its grammars');
  return JSON.parse(answer) as Read;
}
