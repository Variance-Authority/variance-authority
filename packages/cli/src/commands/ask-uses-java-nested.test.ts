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

  it('keeps the outer type its own answer: its member of another name is not read through the nested type', async () => {
    checkout(NESTED);
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const { code, out } = await run(['ask', 'uses', '--name', 'SIZE', '--file', LIMITS]);
    expect(code).toBe(EXIT_CLEAN);
    expect(out).toMatch(new RegExp(`^${TYPE_USER.replaceAll('.', '\\.')}:7 — read$`, 'm'));
    expect(out).not.toContain(IMPORT_USER);
    expect(out).not.toMatch(new RegExp(`${TYPE_USER.replaceAll('.', '\\.')}:6\\b`));
  });
});
