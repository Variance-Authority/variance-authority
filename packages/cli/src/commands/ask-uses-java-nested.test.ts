import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EXIT_CLEAN } from '../exit.js';
import { checkout, run } from './ask-packages.fixture.js';

/**
 * `variance ask uses` over a Java type declared in another: the files that
 * import it by name, with the lines that use it, and the lines that write it
 * through its outer type, as a type or to read a member.
 */

const cwd = process.cwd();

beforeEach(() => {
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-uses-java-nested-cache-')));
});

afterEach(() => {
  process.chdir(cwd);
  vi.unstubAllEnvs();
});

const LIMITS = 'lib/src/main/java/p/Limits.java';
const IMPORT_USER = 'app/src/main/java/q/ImportUser.java';
const QUALIFIED_USER = 'app/src/main/java/q/QualifiedUser.java';
const TYPE_USER = 'app/src/main/java/q/TypeUser.java';

const NESTED = {
  'settings.gradle': "include 'lib', 'app'\n",
  'lib/build.gradle': "plugins { id 'java-library' }\n",
  'app/build.gradle': "plugins { id 'java' }\ndependencies { implementation project(':lib') }\n",
  [LIMITS]: [
    'package p;', //                                                1
    '', //                                                          2
    'public final class Limits {', //                               3
    '    public static final class Paged {', //                     4
    '        public static final int MAX = 100;', //                5
    '    }', //                                                     6
    '    public static final int SIZE = 10;', //                    7
    '}', //                                                         8
    '',
  ].join('\n'),
  [IMPORT_USER]: [
    'package q;', //                                                1
    '', //                                                          2
    'import p.Limits.Paged;', //                                    3
    '', //                                                          4
    'class ImportUser {', //                                        5
    '    int max() { return Paged.MAX; }', //                       6
    '}', //                                                         7
    '',
  ].join('\n'),
  [QUALIFIED_USER]: [
    'package q;', //                                                1
    '', //                                                          2
    'import p.Limits;', //                                          3
    '', //                                                          4
    'class QualifiedUser {', //                                     5
    '    int max() { return Limits.Paged.MAX; }', //                6
    '}', //                                                         7
    '',
  ].join('\n'),
  [TYPE_USER]: [
    'package q;', //                                                1
    '', //                                                          2
    'import p.Limits;', //                                          3
    '', //                                                          4
    'class TypeUser {', //                                          5
    '    Limits.Paged make() { return new Limits.Paged(); }', //    6
    '    int size() { return Limits.SIZE; }', //                    7
    '}', //                                                         8
    '',
  ].join('\n'),
};

describe('variance ask uses over a Java type declared in another', () => {
  it('lists the import of the nested type with its use, and its outer-qualified uses as a type and as a receiver', async () => {
    checkout(NESTED);
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const { code, out } = await run(['ask', 'uses', '--name', 'Paged', '--file', LIMITS]);
    expect(code).toBe(EXIT_CLEAN);
    expect(out).toMatch(new RegExp(`^\`Limits\\.Paged\`, declared at ${LIMITS.replaceAll('.', '\\.')}:4, is imported by its own name:\\n\\nImported in 1 place\\.$`, 'm'));
    expect(out).toMatch(new RegExp(`^${IMPORT_USER.replaceAll('.', '\\.')}:3; used on line 6$`, 'm'));
    expect(out).toMatch(new RegExp(`^${TYPE_USER.replaceAll('.', '\\.')}:6 — read$`, 'm'));
    expect(out).toMatch(new RegExp(`^${QUALIFIED_USER.replaceAll('.', '\\.')}:6 — read$`, 'm'));
  });

  it('reads a member of the outer type through the outer type alone, not through the nested type', async () => {
    checkout(NESTED);
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const { code, out } = await run(['ask', 'uses', '--name', 'SIZE', '--file', LIMITS]);
    expect(code).toBe(EXIT_CLEAN);
    expect(out).toMatch(new RegExp(`^${TYPE_USER.replaceAll('.', '\\.')}:7 — read$`, 'm'));
    expect(out).not.toContain(IMPORT_USER);
    expect(out).not.toMatch(new RegExp(`${TYPE_USER.replaceAll('.', '\\.')}:6\\b`));
  });
});

const STATIC_NESTED_USER = 'app/src/main/java/q/StaticNestedUser.java';
const STATIC_TOP_USER = 'app/src/main/java/q/StaticTopUser.java';
const STATIC_QUALIFIED_USER = 'app/src/main/java/q/StaticQualifiedUser.java';
const STATIC_WIDE_USER = 'app/src/main/java/q/StaticWideUser.java';
const STATIC_COMMENTED_USER = 'app/src/main/java/q/StaticCommentedUser.java';
const STATIC_USERS = [STATIC_NESTED_USER, STATIC_QUALIFIED_USER, STATIC_WIDE_USER, STATIC_COMMENTED_USER];

/** Static imports of a member of the nested type, beside other uses of it, and of a member of the outer type. */
const STATIC_NESTED = {
  'settings.gradle': NESTED['settings.gradle'],
  'lib/build.gradle': NESTED['lib/build.gradle'],
  'app/build.gradle': NESTED['app/build.gradle'],
  [LIMITS]: NESTED[LIMITS],
  [STATIC_NESTED_USER]: 'package q;\n\nimport static p.Limits.Paged.MAX;\n\nclass StaticNestedUser { int max() { return MAX; } }\n',
  [STATIC_TOP_USER]: 'package q;\n\nimport static p.Limits.SIZE;\n\nclass StaticTopUser { int size() { return SIZE; } }\n',
  [STATIC_QUALIFIED_USER]:
    'package q;\n\nimport static p.Limits.Paged.MAX;\n\nclass StaticQualifiedUser { int m() { return p.Limits.Paged.MAX + MAX; } }\n',
  [STATIC_WIDE_USER]:
    'package q;\n\nimport static p.Limits.Paged.MAX;\nimport p.Limits.*;\n\nclass StaticWideUser { int m() { return Paged.MAX + MAX; } }\n',
  [STATIC_COMMENTED_USER]:
    'package q;\n\nimport /* c */ static p.Limits.Paged.MAX;\n\nclass StaticCommentedUser { int max() { return MAX; } }\n',
};

const at = (file: string) => new RegExp(`^${file.replaceAll('.', '\\.')}:3\\b`, 'm');
const rows = (out: string, file: string) => out.split('\n').filter((row) => at(file).test(row)).length;

describe('variance ask uses over a static import of a member of a Java nested type', () => {
  it('lists the import as a use of the nested type and of its outer type, once each, and a member of the outer type as no use of the nested type', async () => {
    checkout(STATIC_NESTED);
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const paged = await run(['ask', 'uses', '--name', 'Paged', '--file', LIMITS]);
    expect(paged.code).toBe(EXIT_CLEAN);
    for (const user of STATIC_USERS) expect(rows(paged.out, user), user).toBe(1);
    expect(paged.out).not.toContain(STATIC_TOP_USER);

    const limits = await run(['ask', 'uses', '--name', 'Limits']);
    expect(limits.code).toBe(EXIT_CLEAN);
    for (const user of [...STATIC_USERS, STATIC_TOP_USER]) expect(rows(limits.out, user), user).toBe(1);
  });
});

const OUTER = 'lib/src/main/java/p/Outer.java';
const SAME_PACKAGE_USER = 'lib/src/main/java/p/SamePackageUser.java';
const OUTER_USER = 'app/src/main/java/q/OuterUser.java';
const MIDDLE_USER = 'app/src/main/java/q/MiddleUser.java';
const DEEP_USER = 'app/src/main/java/q/DeepUser.java';
const INNER_USER = 'app/src/main/java/q/InnerUser.java';

/** A type nested two deep and one three deep, written through each type that encloses it. */
const DEEPLY_NESTED = {
  'settings.gradle': NESTED['settings.gradle'],
  'lib/build.gradle': NESTED['lib/build.gradle'],
  'app/build.gradle': NESTED['app/build.gradle'],
  [OUTER]: [
    'package p;', //                                                                       1
    'public final class Outer {', //                                                       2
    '    public static final class Middle {', //                                           3
    '        public static final class Inner {', //                                        4
    '            public static final int MAX = 100;', //                                   5
    '            public static final class Deep { public static final int LIMIT = 1; }', // 6
    '        }', //                                                                        7
    '    }', //                                                                            8
    '}', //                                                                                9
    '',
  ].join('\n'),
  [OUTER_USER]: [
    'package q;', //                                                1
    'import p.Outer;', //                                           2
    'class OuterUser {', //                                         3
    '    Outer.Middle.Inner make() { return null; }', //            4
    '    int max() { return Outer.Middle.Inner.MAX; }', //          5
    '}', //                                                         6
    '',
  ].join('\n'),
  [MIDDLE_USER]: [
    'package q;', //                                                1
    'import p.Outer.Middle;', //                                    2
    'class MiddleUser {', //                                        3
    '    Middle.Inner make() { return null; }', //                  4
    '    int max() { return Middle.Inner.MAX; }', //                5
    '    int limit() { return Middle.Inner.Deep.LIMIT; }', //       6
    '}', //                                                         7
    '',
  ].join('\n'),
  [SAME_PACKAGE_USER]: 'package p;\nclass SamePackageUser { int max() { return Outer.Middle.Inner.MAX; } }\n',
  [DEEP_USER]: 'package q;\nimport p.Outer;\nclass DeepUser { int limit() { return Outer.Middle.Inner.Deep.LIMIT; } }\n',
  [INNER_USER]: 'package q;\nimport p.Outer.Middle.Inner;\nclass InnerUser { Inner make() { return null; } }\n',
};

const read = (file: string, line: number) => new RegExp(`^${file.replaceAll('.', '\\.')}:${line} — read$`, 'm');

describe('variance ask uses over a Java type nested two deep or more', () => {
  it('lists each line that writes it through any type that encloses it, at every depth', async () => {
    checkout(DEEPLY_NESTED);
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const inner = await run(['ask', 'uses', '--name', 'Inner', '--file', OUTER]);
    expect(inner.code).toBe(EXIT_CLEAN);
    for (const [file, line] of [
      [MIDDLE_USER, 4],
      [MIDDLE_USER, 5],
      [MIDDLE_USER, 6],
      [OUTER_USER, 4],
      [OUTER_USER, 5],
      [SAME_PACKAGE_USER, 2],
      [DEEP_USER, 3],
    ] as const) {
      expect(inner.out, `${file}:${line}`).toMatch(read(file, line));
    }
    expect(inner.out).toMatch(new RegExp(`^${INNER_USER.replaceAll('.', '\\.')}:2\\b`, 'm'));

    const deep = await run(['ask', 'uses', '--name', 'Deep', '--file', OUTER]);
    expect(deep.code).toBe(EXIT_CLEAN);
    expect(deep.out).toMatch(read(DEEP_USER, 3));
    expect(deep.out).toMatch(read(MIDDLE_USER, 6));

    const middle = await run(['ask', 'uses', '--name', 'Middle', '--file', OUTER]);
    expect(middle.code).toBe(EXIT_CLEAN);
    expect(middle.out).toMatch(read(OUTER_USER, 4));
    expect(middle.out).toMatch(read(OUTER_USER, 5));
  });

  it('lists a line that writes a nested type through an import only for the type that import names, not for a sibling of the same name', async () => {
    checkout({
      'settings.gradle': NESTED['settings.gradle'],
      'lib/build.gradle': NESTED['lib/build.gradle'],
      'app/build.gradle': NESTED['app/build.gradle'],
      [OUTER]: [
        'package p;', //                                                                          1
        'public final class Outer {', //                                                          2
        '    public static final class Foo { public static final class Builder { public static final int MAX = 1; } }', // 3
        '    public static final class Bar { public static final class Builder { public static final int MAX = 2; } }', // 4
        '}', //                                                                                   5
        '',
      ].join('\n'),
      [OUTER_USER]: 'package q;\nimport p.Outer;\nclass OuterUser { int max() { return Outer.Foo.Builder.MAX; } }\n',
      [MIDDLE_USER]: 'package q;\nimport p.Outer.Foo;\nclass MiddleUser { int max() { return Foo.Builder.MAX; } }\n',
      [INNER_USER]: 'package q;\nimport p.Outer.Foo.Builder;\nclass InnerUser { int max() { return Builder.MAX; } }\n',
    });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const { code, out } = await run(['ask', 'uses', '--name', 'MAX', '--file', OUTER]);
    expect(code).toBe(EXIT_CLEAN);
    for (const file of [OUTER_USER, MIDDLE_USER, INNER_USER]) expect(out, file).toMatch(read(file, 3));
    expect(out).toContain('`Outer.Foo.Builder.MAX`, declared at lib/src/main/java/p/Outer.java:3, is used in 3 places:');
    expect(out).toContain('No line uses `MAX` through a value whose type is written as `Outer.Bar.Builder` at lib/src/main/java/p/Outer.java:4.');
  });
});
