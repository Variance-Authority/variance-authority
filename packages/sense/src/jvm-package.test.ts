import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FileRecord } from '@variance-authority/core/relate';
import { scanRelations } from './test-support/scan.js';

/**
 * A Java type sees the types of its own package with no import, and Java's
 * filename rule puts each public one in the file named after it. So a
 * same-package edge goes to the file a name the source uses is declared in,
 * not to every file that shares the package (#2346).
 */

const MAIN = 'app/src/main/java/com/acme/app';
const TEST = 'app/src/test/java/com/acme/app';

const FILES: Readonly<Record<string, string>> = {
  'app/pom.xml': '',
  'other/pom.xml': '',
  [`${MAIN}/Service.java`]: [
    'package com.acme.app;',
    '',
    'import java.util.List;',
    '',
    'public class Service {',
    '  private final Helper helper = new Helper();',
    '  private Nested nested;',
    '  @Override',
    '  public String toString() { return List.of(helper).toString(); }',
    '  static class Nested {}',
    '}',
    '',
  ].join('\n'),
  [`${MAIN}/Helper.java`]: 'package com.acme.app;\nclass Helper { static void help() {} }\n',
  [`${MAIN}/Unrelated.java`]: 'package com.acme.app;\nclass Unrelated {}\n',
  [`${MAIN}/Nested.java`]: 'package com.acme.app;\nclass Nested {}\n',
  [`${MAIN}/Marker.java`]: 'package com.acme.app;\n@interface Marker {}\n',
  [`${MAIN}/Clock.java`]: 'package com.acme.app;\nclass Clock { static long now() { return 0; } }\n',
  [`${MAIN}/Port.java`]: 'package com.acme.app;\n@Marker\nclass Port { long at = Clock.now(); Runnable run = Helper::help; }\n',
  [`${TEST}/Clock.java`]: 'package com.acme.app;\nclass Clock { static long now() { return 1; } }\n',
  [`${TEST}/ServiceTest.java`]: 'package com.acme.app;\nclass ServiceTest { Service service; long at = Clock.now(); }\n',
  [`${MAIN}/Canvas.java`]: 'package com.acme.app;\nclass Canvas { Widget widget; }\n',
  // Kotlin, so named for none of its types, and holding a function Java sees only as `ShapesKt.draw`.
  [`${MAIN}/shapes.kt`]: 'package com.acme.app\n\nclass Widget\n\nfun draw() {}\n',
  'other/src/main/java/com/acme/app/ElsewhereInPackage.java': 'package com.acme.app;\nclass ElsewhereInPackage {}\n',
};

describe('a Java file and its own package', () => {
  let root: string;
  let records: readonly FileRecord[];

  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'variance-jvm-package-'));
    for (const [path, contents] of Object.entries(FILES)) {
      const absolute = join(root, path);
      await mkdir(dirname(absolute), { recursive: true });
      await writeFile(absolute, contents, 'utf8');
    }
    records = await scanRelations({ root, dirs: ['.'], digests: false });
  });

  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });

  const edgesOf = (file: string): readonly string[] =>
    (records.find((record) => record.file === file)?.edges ?? []).map((edge) => edge.to);

  it('links a file only to the same-package file whose type it names', () => {
    // `Nested` is the file's own nested class, which shadows `Nested.java`;
    // `String` and `Override` are the platform's, and land nowhere.
    expect(edgesOf(`${MAIN}/Service.java`)).toEqual([`${MAIN}/Helper.java`]);
  });

  it('reads a name where a type stands in an expression or an annotation', () => {
    expect(edgesOf(`${MAIN}/Port.java`)).toEqual([`${MAIN}/Clock.java`, `${MAIN}/Helper.java`, `${MAIN}/Marker.java`]);
  });

  it('lands a main file on the main copy of a name a test root declares too, and a test on its own', () => {
    expect(edgesOf(`${TEST}/ServiceTest.java`)).toEqual([`${MAIN}/Service.java`, `${TEST}/Clock.java`]);
  });

  it('lands a name on the Kotlin file that declares the type, and no other name on any Kotlin file', () => {
    expect(edgesOf(`${MAIN}/Canvas.java`)).toEqual([`${MAIN}/shapes.kt`]);
  });

  it('gives a file that names nothing of its package no edge into it', () => {
    expect(edgesOf(`${MAIN}/Unrelated.java`)).toEqual([]);
  });
});
