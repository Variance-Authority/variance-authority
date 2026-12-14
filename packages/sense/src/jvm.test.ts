import { describe, expect, it } from 'vitest';
import { native } from './addon.js';
import type { Read } from './read.js';

/**
 * Two syntaxes over one resolution algorithm.
 *
 * Nothing in a JVM import separates this repository's packages from the
 * platform's, so every request is a guess and a miss is silence. What a file
 * does say for certain is its own package: two classes in one package see each
 * other with no import at all, and a reader that only reads `import`
 * statements reports them as unrelated. A Java file names the types it uses,
 * so it asks for those; a Kotlin function may live in any file of its package.
 */

describe('what a JVM file asks for', () => {
  it('asks its own package for each name a Java file uses where a type stands, which nothing in the file imports', () => {
    const java = readJava([
      'package a.b;',
      'import a.c.Shadow;',
      'class Thing<T> extends Base {',
      '  Helper helper; Shadow shadow; T held; Inner inner;',
      '  static class Inner {}',
      '  @Mark void go() { Util.run(); Runnable later = Ref::call; long at = Clock.NOW; }',
      '}',
      '',
    ].join('\n'));

    // `Shadow` is imported, `T` and `Inner` are the file's own, and each hides a same-package type of its name.
    expect(java.requests.filter((request) => request.item !== true).map((request) => request.value)).toEqual([
      'a.c.Shadow', 'a.b.Base', 'a.b.Helper', 'a.b.Mark', 'a.b.Util', 'a.b.Runnable', 'a.b.Ref', 'a.b.Clock',
    ]);
    expect(java.requests.find((request) => request.value === 'a.b.Util')?.line).toBe(6);
  });

  it('reads the type a record pattern and a qualified annotation name, which the grammar spells as plain identifiers', () => {
    const java = readJava([
      'package a.b;',
      '@Config.Property class Thing {',
      '  void go(Object held) { if (held instanceof Point(int x, int y)) {} }',
      '}',
      '',
    ].join('\n'));

    expect(java.requests.filter((request) => request.item !== true).map((request) => request.value)).toEqual(['a.b.Config', 'a.b.Object', 'a.b.Point']);
  });

  it('asks for each prefix of a qualified name a Java body writes, as an item bound to its last part, unless a value or an imported type heads it', () => {
    const java = readJava([
      'package com.example.app;',
      'import a.c.Shadow;',
      'public class Inline {',
      '    private final int first = com.example.util.Numbers.one();',
      '    private com.example.util.Counter counter = new com.example.util.Counter();',
      '    private Ledger ledger; private Shadow.Inner held;',
      '    int two() {',
      '        ledger.books.post(); this.counter.add(); switch (held) { case Shadow.Inner p -> p.x.y(); default -> {} }',
      '        return com.example.util.Numbers.TWO;',
      '    }',
      '}',
      '',
    ].join('\n'));

    const items = java.requests.filter((request) => request.item === true);
    expect(items.map((request) => [request.value, request.bindings[0]?.local, request.line])).toEqual([
      ['com.example', 'example', 4],
      ['com.example.util', 'util', 4],
      ['com.example.util.Numbers', 'Numbers', 4],
      ['com.example.util.Counter', 'Counter', 5],
      ['com.example.util.Numbers.TWO', 'TWO', 9],
    ]);
    expect(items.every((request) => request.guessed === true)).toBe(true);
  });

  it('reads the annotation a package-info file puts on its package', () => {
    const java = readJava(['@Owned', 'package a.b;', ''].join('\n'));

    expect(java.requests.map((request) => request.value)).toEqual(['a.b.Owned']);
  });

  it('asks a Kotlin file for its whole package, since a top-level function may live in any file of it', () => {
    const kotlin = readKotlin('package a.b\n\nclass Thing\n');

    expect(kotlin.requests[0]?.value).toBe('a.b.*');
  });

  it('marks every import a guess, because the syntax cannot say whose it is', () => {
    const read = readJava('package a.b;\nimport java.util.List;\nimport a.c.Other;\nclass Thing {}\n');

    expect(read.requests.every((request) => request.guessed === true)).toBe(true);
  });

  it('reads a wildcard import as the package rather than as a name', () => {
    const java = readJava('import a.c.*;\nclass Thing {}\n');
    const kotlin = readKotlin('import a.c.*\nimport a.d.Named\n');

    expect(java.requests.map((request) => request.value)).toEqual(['a.c.*']);
    expect(kotlin.requests.map((request) => request.value)).toEqual(['a.c.*', 'a.d.Named']);
  });

  it('asks a Java package imported on demand for each type the body names, as an item whose binding is in scope, not one it declares or imports by name', () => {
    const java = readJava('package a.b;\nimport a.c.*;\nimport a.d.Named;\nclass Thing {\n  Widget widget; Named named; Thing next;\n}\n');

    const items = java.requests.filter((request) => request.item === true);
    expect(items.map((request) => [request.value, request.bindings[0]?.local, request.line, request.binds])).toEqual([['a.c.Widget', 'Widget', 5, true]]);
    expect(java.requests.find((request) => request.value === 'a.c.*')).toBeDefined();
  });

  it('binds a Kotlin import under its alias', () => {
    const read = readKotlin('import a.c.Other as Renamed\n');

    expect(read.requests[0]?.bindings[0]?.local).toBe('Renamed');
  });

  it('publishes the public top-level declarations of either language', () => {
    const java = readJava('package a;\npublic class Thing {}\ninterface Seen {}\n');
    const kotlin = readKotlin(
      'package a\n\nclass Thing\nfun parse() {}\nobject Registry\ntypealias Name = String\nval version = 1\n',
    );

    expect((java.exports ?? []).map((entry) => entry.exported)).toEqual(['Thing']);
    expect((kotlin.exports ?? []).map((entry) => entry.exported))
      .toEqual(['Thing', 'parse', 'Registry', 'Name', 'version']);
  });

  it('keeps a top-level Java type without `public` to its package, and publishes a `public` one whatever its other modifiers', () => {
    const read = readJava([
      'package a;',
      '',
      'final class Thing {}',
      'abstract class Other {}',
      'interface Port {}',
      'enum Mode { ON }',
      'record Point(int x) {}',
      '@interface Mark {}',
      '@Deprecated public final class Open {}',
      '',
    ].join('\n'));

    expect((read.exports ?? []).map((entry) => entry.exported)).toEqual(['Open']);
    expect(read.symbols?.map(({ name, reach }) => ({ name, reach }))).toEqual([
      { name: 'Thing', reach: 'package' },
      { name: 'Other', reach: 'package' },
      { name: 'Port', reach: 'package' },
      { name: 'Mode', reach: 'package' },
      { name: 'Point', reach: 'package' },
      { name: 'Mark', reach: 'package' },
      { name: 'Open', reach: undefined },
    ]);
  });

  it('keeps a top-level Kotlin `private` to its file, and publishes an `internal` one to its module', () => {
    const read = readKotlin('package a\n\nprivate fun helper() {}\nprivate val cache = 1\ninternal class Thing\n');

    expect((read.exports ?? []).map((entry) => entry.exported)).toEqual(['Thing']);
    expect(read.symbols?.map(({ name, reach }) => ({ name, reach }))).toEqual([
      { name: 'helper', reach: 'file' },
      { name: 'cache', reach: 'file' },
      { name: 'Thing', reach: undefined },
    ]);
  });

  it('says so when the parser stopped where an import could have been', () => {
    expect(readJava('import a.B;\n@ ~ !\n').unknown).toBe('did not parse cleanly as java, so what it imports may be incomplete.');
  });

  it('reads a file whose only error is inside a body, rather than marking it unknown', () => {
    const read = readJava('import a.B;\nclass Thing { void ( }\n');

    expect(read.requests.map((request) => request.value)).toEqual(['a.B']);
    expect(read.unknown).toBeUndefined();
  });
});

describe('what a Java or Kotlin file declares', () => {
  it('records a Java class with its signature and the doc block above it', () => {
    const contents = ['package a;', '', '/** Start again. */', 'class Relaunch {', '}', ''].join('\n');

    expect(spelled(contents, readJava(contents))).toEqual([
      { name: 'Relaunch', kind: 'class', line: 4, signature: 'class Relaunch', doc: '* Start again. ' },
    ]);
  });

  it('records a Kotlin function with its signature and the doc block above it', () => {
    const contents = ['package a', '', '/** Start again. */', 'fun relaunch(argv: List<String>): Int {', '    return 0', '}', ''].join('\n');

    expect(spelled(contents, readKotlin(contents))).toEqual([
      { name: 'relaunch', kind: 'function', line: 4, signature: 'fun relaunch(argv: List<String>): Int', doc: '* Start again. ' },
    ]);
  });

  it('records the types a Java class and a Kotlin class extend or implement, as each writes them', () => {
    const java = readJava([
      'package com.acme.adapters;',
      'import com.acme.app.Port;',
      '@Singleton',
      'public class PortImpl extends Base<String> implements Port, com.acme.app.Closer {}',
      'interface Wider extends Port {}',
      'class Alone {}',
    ].join('\n'));
    const kotlin = readKotlin('package com.acme.adapters\n\nclass PortImpl : Base<String>(), Port, com.acme.app.Closer\nclass Alone\n');

    expect(java.symbols?.map(({ name, supertypes }) => ({ name, supertypes }))).toEqual([
      { name: 'PortImpl', supertypes: ['Base', 'Port', 'com.acme.app.Closer'] },
      { name: 'Wider', supertypes: ['Port'] },
      { name: 'Alone', supertypes: undefined },
    ]);
    expect(kotlin.symbols?.map(({ name, supertypes }) => ({ name, supertypes }))).toEqual([
      { name: 'PortImpl', supertypes: ['Base', 'Port', 'com.acme.app.Closer'] },
      { name: 'Alone', supertypes: undefined },
    ]);
  });
});

/** A symbol's signature and doc, as the spans it carries cut them from `contents`. */
function spelled(contents: string, read: Read) {
  const cut = (span: { readonly start: number; readonly end: number } | undefined) => span && contents.slice(span.start, span.end);
  return (read.symbols ?? []).map(({ name, kind, line, signature, doc }) => ({ name, kind, line, signature: cut(signature), doc: cut(doc) }));
}

/** What the addon's Java reader answers, which is the only reader there is. */
function readJava(contents: string): Read {
  const answer = native()?.readLanguage('java', contents);
  if (answer == null) throw new Error('these tests read Java through the native addon, built with its grammars');
  return JSON.parse(answer) as Read;
}

/** What the addon's Kotlin reader answers, which is the only reader there is. */
function readKotlin(contents: string): Read {
  const answer = native()?.readLanguage('kotlin', contents);
  if (answer == null) throw new Error('these tests read Kotlin through the native addon, built with its grammars');
  return JSON.parse(answer) as Read;
}
