import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EXIT_CLEAN } from '../exit.js';
import { checkout, run } from './ask-packages.fixture.js';

/**
 * `variance ask discover` and `variance ask uses` over a Java or Kotlin class
 * a container injects under its interface: nothing imports the class, and a
 * call through the interface reaches it by dispatch. Each answer keeps its
 * files and says so in a note, naming the interface's file and how many
 * files may call through it, where another class that implements it is not
 * one. A wildcard import reaches the interface among the files of its package.
 */

const cwd = process.cwd();

beforeEach(() => {
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-supertypes-cache-')));
});

afterEach(() => {
  process.chdir(cwd);
  vi.unstubAllEnvs();
});

const PORT = 'app/src/main/java/com/acme/app/Port.java';
const IMPL = 'adapters/src/main/java/com/acme/adapters/PortImpl.java';
const TASK = 'jobs/src/main/java/com/acme/jobs/Task.java';
const PLAIN = 'jobs/src/main/java/com/acme/jobs/Plain.java';
const KOTLIN = 'kotlin/src/main/kotlin/com/acme/kotlin/KotlinPort.kt';
const WILD = 'wild/src/main/java/com/acme/wild/WildPort.java';

const JVM = {
  [PORT]: 'package com.acme.app;\n\npublic interface Port {\n    String fetch(String key);\n}\n',
  'app/src/main/java/com/acme/app/Clock.java': 'package com.acme.app;\n\npublic class Clock {}\n',
  [IMPL]: [
    'package com.acme.adapters;',
    '',
    'import com.acme.app.Port;',
    'import javax.inject.Singleton;',
    '',
    '@Singleton',
    'public class PortImpl implements Port {',
    '    public String fetch(String key) { return key; }',
    '}',
    '',
  ].join('\n'),
  [KOTLIN]: 'package com.acme.kotlin\n\nimport com.acme.app.Port\n\nclass KotlinPort : Port {\n    override fun fetch(key: String): String = key\n}\n',
  [WILD]: 'package com.acme.wild;\n\nimport com.acme.app.*;\n\npublic class WildPort implements Port {\n    public String fetch(String key) { return key; }\n}\n',
  [TASK]: 'package com.acme.jobs;\n\npublic class Task implements Runnable {\n    public void run() {}\n}\n',
  [PLAIN]: 'package com.acme.jobs;\n\npublic class Plain {}\n',
  'web/src/main/java/com/acme/web/Resource.java': [
    'package com.acme.web;',
    '',
    'import com.acme.app.Port;',
    'import javax.inject.Inject;',
    '',
    'public class Resource {',
    '    private final Port port;',
    '',
    '    @Inject',
    '    public Resource(Port port) { this.port = port; }',
    '}',
    '',
  ].join('\n'),
};

const dispatch = (name: string, file: string): string =>
  `\`${name}\` in ${file} names \`Port\` as its supertype, declared at ${PORT}:3, which 1 other file imports: ` +
  `a call through \`Port\` may reach \`${name}\` by dispatch, which no import shows. ` +
  `\`variance ask discover --to ${PORT}\` lists the files that may reach ${file} through it.`;

describe('variance ask over a class injected under its interface', () => {
  it('keeps what discover and uses list, and names the interface a call reaches the class through', async () => {
    checkout(JVM);
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    for (const [name, file] of [['PortImpl', IMPL], ['KotlinPort', KOTLIN], ['WildPort', WILD]] as const) {
      const discovered = await run(['ask', 'discover', '--to', file]);
      expect(discovered.code).toBe(EXIT_CLEAN);
      expect(discovered.out).toContain(`1 file reaching \`${file}\``);
      expect(discovered.out).toContain(`note: ${dispatch(name, file)}`);

      const used = await run(['ask', 'uses', '--name', name]);
      expect(used.code).toBe(EXIT_CLEAN);
      expect(used.out).toContain('nothing in this workspace imports it');
      expect(used.out).toContain(
        `\`${name}\` names \`Port\` as its supertype, declared at ${PORT}:3, which 1 other file imports: ` +
          `a call through \`Port\` may reach \`${name}\` by dispatch, which no import shows. \`variance ask uses --name Port\` lists those.`,
      );
    }
  });

  it('adds no note for a class whose supertype no file here declares, or that names none', async () => {
    checkout(JVM);
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    for (const [name, file] of [['Task', TASK], ['Plain', PLAIN]] as const) {
      expect((await run(['ask', 'discover', '--to', file])).out).not.toContain('as its supertype');
      expect((await run(['ask', 'uses', '--name', name])).out).not.toContain('as its supertype');
    }
  });
});
