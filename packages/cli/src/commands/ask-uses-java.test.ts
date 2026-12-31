import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EXIT_CLEAN } from '../exit.js';
import { checkout, run } from './ask-packages.fixture.js';

/**
 * `variance ask uses` over a Java type and its members: the lines of a Java
 * file that name an imported type — a static call or field, a declaration, an
 * `implements` — and the lines that reach a member through a value whose
 * declaration writes the type, or that implement it. A comment, a string, the
 * import line and a value of another type that shares the name are no use.
 */

const cwd = process.cwd();

beforeEach(() => {
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-uses-java-cache-')));
});

afterEach(() => {
  process.chdir(cwd);
  vi.unstubAllEnvs();
});

const AGENT = 'lib/src/main/java/app/Agent.java';
const BOOKS = 'lib/src/main/java/app/Books.java';
const CLOSING = 'lib/src/main/java/app/Closing.java';

const LEDGERS = {
  'settings.gradle': "include 'lib'\n",
  'lib/build.gradle': "plugins { id 'java' }\n",
  'lib/src/main/java/rt/Presence.java': 'package rt;\n\npublic final class Presence {\n    public static boolean on;\n    public static void fail(String name) {}\n}\n',
  'lib/src/main/java/rt/Ledger.java': 'package rt;\n\npublic interface Ledger {\n    void post(String entry);\n}\n',
  [AGENT]: [
    'package app;', //                                     1
    '', //                                                 2
    'import rt.Presence;', //                              3
    '', //                                                 4
    '/** Turns {@link Presence} on. */', //                5
    'public final class Agent {', //                       6
    '    static void start() {', //                        7
    '        Presence.on = true;', //                      8
    '        Presence.fail("agent");', //                  9
    '        String owner = "rt/Presence";', //            10
    '    }', //                                            11
    '}', //                                                12
    '',
  ].join('\n'),
  [BOOKS]: [
    'package app;', //                                     1
    '', //                                                 2
    'import rt.Ledger;', //                                3
    '', //                                                 4
    'public final class Books {', //                       5
    '    private final Ledger ledger;', //                 6
    '    Books(Ledger given) { this.ledger = given; }', // 7
    '    void close() {', //                               8
    '        ledger.post("closed");', //                   9
    '    }', //                                            10
    '    void elsewhere(StringBuilder ledger) {', //       11
    '        ledger.append("other");', //                  12
    '    }', //                                            13
    '}', //                                                14
    '',
  ].join('\n'),
  [CLOSING]: [
    'package app;', //                                     1
    '', //                                                 2
    'import rt.Ledger;', //                                3
    '', //                                                 4
    'public final class Closing implements Ledger {', //  5
    '    public void post(String entry) {}', //            6
    '    public void tally() {}', //                       7
    '}', //                                                8
    '',
  ].join('\n'),
};

const SHAPES = 'lib/src/main/java/org/example/shapes';

/** A package-private class and a public interface, each named from its own package with no import, in two roots of one module and a test root of another. */
const OWN_PACKAGE = {
  'settings.gradle': "include 'lib', 'app'\n",
  'lib/build.gradle': "plugins { id 'java' }\n",
  'app/build.gradle': "plugins { id 'java' }\n",
  [`${SHAPES}/Area.java`]: 'package org.example.shapes;\n\nclass Area {\n    static double of(double w, double h) { return w * h; }\n}\n',
  [`${SHAPES}/Rect.java`]: 'package org.example.shapes;\n\npublic class Rect {\n    public double area(double w, double h) { return Area.of(w, h); }\n}\n',
  [`${SHAPES}/Resolver.java`]: 'package org.example.shapes;\n\npublic interface Resolver { String resolve(String key); }\n',
  [`${SHAPES}/CachingResolver.java`]: 'package org.example.shapes;\n\npublic interface CachingResolver extends Resolver { void clear(); }\n',
  'lib/src/test/java/org/example/shapes/AreaTest.java': 'package org.example.shapes;\n\nclass AreaTest {\n    void squares() { assert Area.of(2, 2) == 4; }\n}\n',
  'app/src/test/java/org/example/shapes/SplitTest.java': 'package org.example.shapes;\n\nclass SplitTest {\n    void twice() { assert Area.of(1, 2) == 2; }\n}\n',
};

describe('variance ask over a Java type its own package names without an import', () => {
  it('calls a class without `public` declared, not exported, and lists each file of its package that names it', async () => {
    checkout(OWN_PACKAGE);
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const uses = await run(['ask', 'uses', '--name', 'Area']);
    expect(uses.code).toBe(EXIT_CLEAN);
    expect(uses.out.split('\n')[0]).toBe(`\`Area\` [class] is declared, not exported, at ${SHAPES}/Area.java:3, so only its package can name it.`);
    for (const at of [`${SHAPES}/Rect.java:4`, 'lib/src/test/java/org/example/shapes/AreaTest.java:4', 'app/src/test/java/org/example/shapes/SplitTest.java:4']) {
      expect(uses.out).toMatch(new RegExp(`^${at.replaceAll('.', '\\.')}\\b`, 'm'));
    }
    expect(uses.out).toContain('\n\nNamed in 3 places.\n');
    expect(uses.out).not.toMatch(/\bexported at\b|without being published|\bimported\b/i);

    const symbol = await run(['ask', 'symbol', '--name', 'Area']);
    expect(symbol.code).toBe(EXIT_CLEAN);
    expect(symbol.out).toContain(`Area [class]\ndeclared, not exported, at ${SHAPES}/Area.java:3\n`);
    expect(symbol.out).toContain('Only the files of its package can name it: it is not `public`.');
    expect(symbol.out).not.toContain('without being published');

    const search = await run(['ask', 'search', '--query', 'area']);
    expect(search.code).toBe(EXIT_CLEAN);
    const kept = search.out.indexOf('declared somewhere in the repository, outside the file\'s exports:');
    expect(kept).toBeGreaterThanOrEqual(0);
    expect(search.out.indexOf(`Area [class] — the repository · ${SHAPES}/Area.java:3`)).toBeGreaterThan(kept);
  });

  it('reads the lines of a file of its package as a consumer of a class without `public`, and tells a file of another package that none names it', async () => {
    const plot = 'lib/src/main/java/org/example/plot/Plot.java';
    checkout({ ...OWN_PACKAGE, [plot]: 'package org.example.plot;\n\npublic class Plot {\n    String label = "Area";\n}\n' });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const inside = await run(['ask', 'uses', '--name', 'Area', '--consumer', `${SHAPES}/Rect.java`]);
    expect(inside.code).toBe(EXIT_CLEAN);
    expect(inside.out).toContain(`\`Area\` from ${SHAPES}/Area.java:3 in ${SHAPES}/Rect.java:\n  4: public double area(double w, double h) { return Area.of(w, h); }\n`);

    const outside = await run(['ask', 'uses', '--name', 'Area', '--consumer', plot]);
    expect(outside.code).toBe(EXIT_CLEAN);
    expect(outside.out).toContain(`No indexed line of ${plot} names \`Area\`, declared at ${SHAPES}/Area.java:3, so only its package can name it.`);
  });

  it('lists the file of its package that extends a public interface, which stays exported', async () => {
    checkout(OWN_PACKAGE);
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const { code, out } = await run(['ask', 'uses', '--name', 'Resolver']);
    expect(code).toBe(EXIT_CLEAN);
    expect(out).toContain(`it is exported at ${SHAPES}/Resolver.java:3.`);
    expect(out).toMatch(new RegExp(`^${SHAPES}/CachingResolver\\.java:3\\b`, 'm'));
  });
});

const STATIC_WILD = 'app/src/main/java/q/StaticWild.java';
const NESTED_WILD = 'app/src/main/java/q/NestedWild.java';
const PACKAGE_WILD = 'app/src/main/java/q/PackageWild.java';
const NAMED_WILD = 'app/src/main/java/q/NamedWild.java';
const BARE_WILD = 'app/src/main/java/q/BareWild.java';
const MEMBER_WILD = 'app/src/main/java/q/MemberWild.java';

/** Two on-demand imports of a type's members, which are not packages, and three of a package. */
const ON_DEMAND = {
  'settings.gradle': "include 'lib', 'app'\n",
  'lib/build.gradle': "plugins { id 'java' }\n",
  'app/build.gradle': "plugins { id 'java' }\n",
  'lib/src/main/java/p/Units.java': 'package p;\n\npublic final class Units {\n    public static int toCm(int inches) { return inches * 254 / 100; }\n}\n',
  'lib/src/main/java/p/Limits.java':
    'package p;\n\npublic final class Limits {\n    public static final class PagedReadLimits {\n        public static final int MAX_PAGE = 100;\n    }\n}\n',
  [STATIC_WILD]: 'package q;\nimport static p.Units.*;\nclass StaticWild { int n = toCm(3); }\n',
  [NESTED_WILD]: 'package q;\nimport p.Limits.*;\nclass NestedWild { int n = PagedReadLimits.MAX_PAGE; }\n',
  'lib/src/main/java/r/Limits.java': 'package r;\n\npublic final class Limits {}\n',
  [PACKAGE_WILD]: 'package q;\nimport p.*;\nclass PackageWild {\n    Units units;\n    Units other() { return units; }\n}\n',
  [NAMED_WILD]: 'package q;\nimport p.*;\nimport r.Limits;\nclass NamedWild {\n    Limits limits;\n}\n',
  [BARE_WILD]: 'package q;\nimport p.*;\nclass BareWild {\n    String name;\n}\n',
  [MEMBER_WILD]: 'package q;\nimport p.Units.*;\nclass MemberWild {\n    String name;\n}\n',
};

describe('variance ask over an on-demand import of a Java type', () => {
  it('reaches the type from a static and a type import on demand of its members', async () => {
    checkout(ON_DEMAND);
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const statics = await run(['ask', 'discover', '--from', STATIC_WILD]);
    expect(statics.code).toBe(EXIT_CLEAN);
    expect(statics.out).toMatch(/^1 lib\/src\/main\/java\/p\/Units\.java$/m);

    const nested = await run(['ask', 'discover', '--from', NESTED_WILD]);
    expect(nested.code).toBe(EXIT_CLEAN);
    expect(nested.out).toMatch(/^1 lib\/src\/main\/java\/p\/Limits\.java$/m);
  });

  it('lists a static import on demand as an import of its type', async () => {
    checkout(ON_DEMAND);
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const { code, out } = await run(['ask', 'uses', '--name', 'Units']);
    expect(code).toBe(EXIT_CLEAN);
    expect(out).toMatch(new RegExp(`^${STATIC_WILD.replaceAll('.', '\\.')}:2\\b`, 'm'));
  });

  it('lists a package import on demand for the type its body names, and not for a type it does not name or imports by name', async () => {
    checkout(ON_DEMAND);
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const units = await run(['ask', 'uses', '--name', 'Units']);
    expect(units.code).toBe(EXIT_CLEAN);
    expect(units.out).toMatch(new RegExp(`^${PACKAGE_WILD.replaceAll('.', '\\.')}:4; used on lines 4, 5$`, 'm'));
    expect(units.out).not.toContain(BARE_WILD);
    expect(units.out).not.toContain(NAMED_WILD);

    const own = await run(['ask', 'uses', '--name', 'Limits', '--file', 'lib/src/main/java/p/Limits.java']);
    expect(own.code).toBe(EXIT_CLEAN);
    expect(own.out).not.toContain(NAMED_WILD);
    expect(own.out).not.toContain(BARE_WILD);

    const named = await run(['ask', 'uses', '--name', 'Limits', '--file', 'lib/src/main/java/r/Limits.java']);
    expect(named.code).toBe(EXIT_CLEAN);
    expect(named.out).toMatch(new RegExp(`^${NAMED_WILD.replaceAll('.', '\\.')}:3\\b`, 'm'));
  });

  it('lists an on-demand import of a type for its import line alone, not for a name its body uses', async () => {
    checkout(ON_DEMAND);
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const { code, out } = await run(['ask', 'uses', '--name', 'Units']);
    expect(code).toBe(EXIT_CLEAN);
    expect(out).toMatch(new RegExp(`^${MEMBER_WILD.replaceAll('.', '\\.')}:2$`, 'm'));
    expect(out).not.toContain(`${MEMBER_WILD}:4`);
  });
});

const INLINE = 'app/src/main/java/com/example/app/Inline.java';

/** Two modules, the consumer naming the library's types by their package alone. */
const QUALIFIED = {
  'settings.gradle': "include 'library', 'app'\n",
  'library/build.gradle': "plugins { id 'java-library' }\n",
  'app/build.gradle': "plugins { id 'java' }\ndependencies { implementation project(':library') }\n",
  'library/src/main/java/com/example/util/Numbers.java': 'package com.example.util;\n\npublic final class Numbers {\n    public static final int TWO = 2;\n    public static int one() { return 1; }\n}\n',
  'library/src/main/java/com/example/util/Counter.java': 'package com.example.util;\n\npublic final class Counter {\n    public void add() {}\n}\n',
  [INLINE]: [
    'package com.example.app;', //                                                       1
    '', //                                                                               2
    'public class Inline {', //                                                          3
    '    private final int first = com.example.util.Numbers.one();', //                  4
    '    private com.example.util.Counter counter = new com.example.util.Counter();', // 5
    '}', //                                                                              6
    '',
  ].join('\n'),
};

const NAMESAKE = 'lib/src/main/java/r/Config.java';
const BASE = 'lib/src/main/java/p/sub/Config.java';
const USER = 'app/src/main/java/q/User.java';

/** A class that extends a type of its own name, written by its package, and a consumer importing it. */
const NAMESAKES = {
  'settings.gradle': "include 'lib', 'app'\n",
  'lib/build.gradle': "plugins { id 'java-library' }\n",
  'app/build.gradle': "plugins { id 'java' }\ndependencies { implementation project(':lib') }\n",
  [BASE]: 'package p.sub;\n\npublic class Config {}\n',
  [NAMESAKE]: 'package r;\n\npublic class Config extends p.sub.Config {}\n',
  [USER]: 'package q;\n\nimport r.Config;\n\nclass User {\n    Object make() { return new Config(); }\n}\n',
};

describe('variance ask uses over a Java type', () => {
  it('answers for a class that extends a type of its own name by its package, and lists it as that type\'s use', async () => {
    checkout(NAMESAKES);
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const own = await run(['ask', 'uses', '--name', 'Config', '--file', NAMESAKE]);
    expect(own.code).toBe(EXIT_CLEAN);
    expect(own.out).toContain('`Config` [class] is imported in 1 place');
    expect(own.out).toContain(USER);

    const base = await run(['ask', 'uses', '--name', 'Config', '--file', BASE]);
    expect(base.code).toBe(EXIT_CLEAN);
    expect(base.out).toContain(`${NAMESAKE}:3`);
  });

  it('lists the line of a Java consumer that names a type by its package, with no import', async () => {
    checkout(QUALIFIED);
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const counter = await run(['ask', 'uses', '--name', 'Counter', '--consumer', INLINE]);
    expect(counter.code).toBe(EXIT_CLEAN);
    expect(counter.out).toContain(`\`Counter\` from library/src/main/java/com/example/util/Counter.java:3 in ${INLINE}:\n  5: private com.example.util.Counter counter = new com.example.util.Counter();\n`);

    const { code, out } = await run(['ask', 'uses', '--name', 'Numbers']);
    expect(code).toBe(EXIT_CLEAN);
    expect(out).toContain(INLINE);
    expect(out).not.toContain('nothing in this workspace imports it');
  });

  it('lists the lines of a Java consumer that name an imported class, and not its comment, its string or its import', async () => {
    checkout(LEDGERS);
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const { code, out } = await run(['ask', 'uses', '--name', 'Presence', '--consumer', AGENT]);
    expect(code).toBe(EXIT_CLEAN);
    expect(out).toContain(`\`Presence\` from lib/src/main/java/rt/Presence.java:3 in ${AGENT}:\n  8: Presence.on = true;\n  9: Presence.fail("agent");\n`);
    expect(out).not.toContain('no indexed local use');
    expect(out).not.toMatch(/^ {2}(3|5|10): /m);
  });

  it('lists the field typed by an imported interface and the call through it, and not a value of another type by its name', async () => {
    checkout(LEDGERS);
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const { code, out } = await run(['ask', 'uses', '--name', 'Ledger', '--consumer', BOOKS]);
    expect(code).toBe(EXIT_CLEAN);
    expect(out).toContain(`\`Ledger\` from lib/src/main/java/rt/Ledger.java:3 in ${BOOKS}:\n  6: private final Ledger ledger;\n  7: Books(Ledger given) { this.ledger = given; }\n  9: ledger.post("closed");\n`);
    expect(out).not.toMatch(/^ {2}12: /m);
  });

  it('lists the implements line and the method of a class that implements a member, not one the type does not declare, and the member answer lists the call and the method', async () => {
    checkout(LEDGERS);
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const consumer = await run(['ask', 'uses', '--name', 'Ledger', '--consumer', CLOSING]);
    expect(consumer.code).toBe(EXIT_CLEAN);
    expect(consumer.out).toContain(`\`Ledger\` from lib/src/main/java/rt/Ledger.java:3 in ${CLOSING}:\n  5: public final class Closing implements Ledger {\n  6: public void post(String entry) {}\n`);
    expect(consumer.out).not.toMatch(/^ {2}7: /m);

    const { code, out } = await run(['ask', 'uses', '--name', 'Ledger.post']);
    expect(code).toBe(EXIT_CLEAN);
    expect(out).toContain('`Ledger.post`, declared at lib/src/main/java/rt/Ledger.java:4, is used in 2 places:');
    expect(out).toMatch(new RegExp(`^${BOOKS.replaceAll('.', '\\.')}:9 — (\\S+, )?read$`, 'm'));
    expect(out).toMatch(new RegExp(`^${CLOSING.replaceAll('.', '\\.')}:6 — (\\S+, )?implement$`, 'm'));
    expect(out).not.toContain(':12 —');
    expect(out).not.toContain('read from JavaScript and TypeScript files only');
  });
});

const STATIC_USER = 'app/src/main/java/q/StaticUser.java';

const ENCLOSING = {
  'settings.gradle': "include 'lib', 'app'\n",
  'lib/build.gradle': "plugins { id 'java' }\n",
  'app/build.gradle': "plugins { id 'java' }\ndependencies { implementation project(':lib') }\n",
  'lib/src/main/java/p/Flags.java': 'package p;\n\npublic final class Flags {\n    public static final String GREEN_BUTTON = "green-button";\n}\n',
  'lib/src/main/java/p/Limits.java': 'package p;\n\npublic final class Limits {\n    public static final int MAX_PAGE = 50;\n    public static final class PagedReadLimits {\n        public static final int MAX_PAGE = 100;\n    }\n}\n',
  'lib/src/main/java/p/Units.java': 'package p;\n\npublic final class Units {\n    public static int toCm(int inches) { return inches; }\n}\n',
  'app/src/main/java/q/PlainUser.java': 'package q;\nimport p.Flags;\nclass PlainUser { String on = Flags.GREEN_BUTTON; }\n',
  [STATIC_USER]: 'package q;\nimport static p.Flags.GREEN_BUTTON;\nclass StaticUser { String on = GREEN_BUTTON; }\n',
  'app/src/main/java/q/NestedUser.java': 'package q;\nimport p.Limits.PagedReadLimits;\nclass NestedUser { int most = PagedReadLimits.MAX_PAGE; }\n',
  'app/src/main/java/q/StaticOne.java': 'package q;\nimport static p.Units.toCm;\nclass StaticOne { int cm = toCm(3); }\n',
  'lib/src/main/kotlin/p/util/Helpers.kt': 'package p.util\n\nfun parse(text: String): Int = text.length\n',
  'app/src/main/kotlin/q/KtUser.kt': 'package q\n\nimport p.util.parse\n\nval n = parse("1")\n',
  'lib/src/main/kotlin/p/Box.kt': 'package p\n\nclass Box {\n    class Lid\n}\n',
  'app/src/main/kotlin/q/KtLid.kt': 'package q\n\nimport p.Box.Lid\n\nval lid = Lid()\n',
};

describe('variance ask uses over an import of a member of a Java type', () => {
  it('lists a static import of a member and an import of a nested type as uses of the enclosing type', async () => {
    checkout(ENCLOSING);
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const flags = await run(['ask', 'uses', '--name', 'Flags']);
    expect(flags.code).toBe(EXIT_CLEAN);
    expect(flags.out).toMatch(/^app\/src\/main\/java\/q\/PlainUser\.java:2\b/m);
    expect(flags.out).toMatch(/^app\/src\/main\/java\/q\/StaticUser\.java:2\b/m);

    const limits = await run(['ask', 'uses', '--name', 'Limits']);
    expect(limits.code).toBe(EXIT_CLEAN);
    expect(limits.out).toMatch(/^app\/src\/main\/java\/q\/NestedUser\.java:2; used on line 3$/m);

    const units = await run(['ask', 'uses', '--name', 'Units']);
    expect(units.code).toBe(EXIT_CLEAN);
    expect(units.out).toMatch(/^app\/src\/main\/java\/q\/StaticOne\.java:2\b/m);
  });

  it('lists a Kotlin import of a nested class as a use of the enclosing class', async () => {
    checkout(ENCLOSING);
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const { code, out } = await run(['ask', 'uses', '--name', 'Box']);
    expect(code).toBe(EXIT_CLEAN);
    expect(out).toMatch(/^app\/src\/main\/kotlin\/q\/KtLid\.kt:3\b/m);
  });

  it('counts a Kotlin import of a top-level function from a file of another name for the function, as before', async () => {
    checkout(ENCLOSING);
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const { code, out } = await run(['ask', 'uses', '--name', 'parse']);
    expect(code).toBe(EXIT_CLEAN);
    expect(out).toMatch(/^app\/src\/main\/kotlin\/q\/KtUser\.kt:3$/m);
  });

  it('counts a member read through an imported nested type for the nested type, not the enclosing type', async () => {
    checkout(ENCLOSING);
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const { code, out } = await run(['ask', 'uses', '--name', 'MAX_PAGE', '--file', 'lib/src/main/java/p/Limits.java']);
    expect(code).toBe(EXIT_CLEAN);
    expect(out).toContain('lib/src/main/java/p/Limits.java:4 — Limits\n');
    expect(out).toContain(
      '`Limits.PagedReadLimits.MAX_PAGE`, declared at lib/src/main/java/p/Limits.java:6, is used in 1 place:\n\napp/src/main/java/q/NestedUser.java:3 — read\n',
    );
    expect(out).toContain('No line uses `MAX_PAGE` through a value whose type is written as `Limits` at lib/src/main/java/p/Limits.java:4.');
  });

  it('does not call a static import of a member unused when its lines are not indexed', async () => {
    checkout(ENCLOSING);
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const { code, out } = await run(['ask', 'uses', '--name', 'Flags', '--consumer', STATIC_USER]);
    expect(code).toBe(EXIT_CLEAN);
    expect(out).toContain(`\`Flags\` from lib/src/main/java/p/Flags.java:3 in ${STATIC_USER}`);
    expect(out).toContain('Import on line 2 has no local use lines in the index.');
    expect(out).not.toContain('No indexed import');
    expect(out).not.toContain('no indexed local use');
  });
});
