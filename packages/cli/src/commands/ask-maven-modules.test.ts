import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EXIT_CLEAN } from '../exit.js';
import { run } from './ask-packages.fixture.js';

/**
 * `variance ask` over a Maven multi-module build, which declares no
 * `package.json`: each `pom.xml` that names an `artifactId` of its own is a
 * package on the code map, and every question that names a file's package
 * names its module.
 */

const cwd = process.cwd();

beforeEach(() => {
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-maven-cache-')));
});

afterEach(() => {
  process.chdir(cwd);
  vi.unstubAllEnvs();
});

const HANDLER = 'app/src/main/java/org/example/app/OrderHandler.java';

const parent = '<parent><groupId>org.example</groupId><artifactId>shop</artifactId><version>1</version></parent>';

/** The root aggregator, `lib` and `app` beneath it, and `app`'s handler importing `lib`'s pricing; committed. */
function modules(): string {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'va-maven-')));
  const files: Record<string, string> = {
    'pom.xml': '<project><groupId>org.example</groupId><artifactId>shop</artifactId><packaging>pom</packaging><modules><module>lib</module><module>app</module></modules></project>\n',
    'lib/pom.xml': `<project>${parent}<artifactId>lib</artifactId></project>\n`,
    'app/pom.xml': `<project>${parent}<artifactId>app</artifactId><dependencies><dependency><groupId>org.example</groupId><artifactId>lib</artifactId></dependency></dependencies></project>\n`,
    'lib/src/main/java/org/example/lib/Pricing.java': 'package org.example.lib;\n\npublic class Pricing {\n    public int price() { return 1; }\n}\n',
    [HANDLER]: 'package org.example.app;\n\nimport org.example.lib.Pricing;\n\npublic class OrderHandler {\n    public int handleOrder() { return new Pricing().price(); }\n}\n',
  };
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  for (const args of [['init', '--quiet', '--initial-branch', 'main'], ['config', 'user.email', 'fixture@example.test'], ['config', 'user.name', 'Fixture'], ['add', '-A'], ['commit', '--quiet', '-m', 'the modules']]) {
    execFileSync('git', args, { cwd: root, stdio: 'pipe' });
  }
  process.chdir(root);
  return root;
}

describe('variance ask over a Maven multi-module build', () => {
  it('places every file in the module that holds it', async () => {
    modules();
    expect((await run(['index', '--wait'])).code).toBe(EXIT_CLEAN);

    const classified = await run(['ask', 'classify', '--query', 'order handling in the app module']);
    expect(classified.code, classified.err).toBe(EXIT_CLEAN);
    expect(classified.out).not.toContain('folded into no code map');
    expect(classified.out).toMatch(/^app — package app\b/m);

    const mapped = await run(['ask', 'search', '--query', 'order handling', '--map', 'root']);
    expect(mapped.code, mapped.err).toBe(EXIT_CLEAN);
    expect(mapped.out).not.toContain('folded into no code map');
    expect(mapped.out).not.toContain('No code-map area');
    expect(mapped.out).toMatch(/^app\b.*: 1 files/m);

    const oriented = await run(['ask', 'orient', '--files', HANDLER]);
    expect(oriented.code, oriented.err).toBe(EXIT_CLEAN);
    expect(oriented.out).toMatch(new RegExp(`^  ${HANDLER}  app$`, 'm'));
    expect(oriented.out).toMatch(/^ {4}1 of 1 {2}lib {2}Pricing 1 of 1$/m);

    const used = await run(['ask', 'uses', '--name', 'Pricing']);
    expect(used.code, used.err).toBe(EXIT_CLEAN);
    expect(used.out).toContain('from another package');
    expect(used.out).toMatch(new RegExp(`^${HANDLER}:3 — app\\b`, 'm'));
  });
});
