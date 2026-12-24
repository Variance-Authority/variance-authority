/// <depends path="../bin.ts" />
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import '../bin.fixture.js';
import { record, reindexed, SOURCES, used } from './ask-uses-unrun.fixture.js';

const BIN = fileURLToPath(new URL('../../dist/bin.js', import.meta.url));

const cwd = process.cwd();

beforeEach(() => {
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-uses-prefix-cache-')));
});

afterEach(() => {
  process.chdir(cwd);
  vi.unstubAllEnvs();
});

// In a process of its own: git reads the operator's configuration from the environment the process started with.
it('places a line by the commit where the file changed since, whatever prefixes the operator has git write', async () => {
  const root = await used();
  await record(root);
  writeFileSync(join(root, 'src/page.ts'), `// Three\n// lines\n// above.\n${SOURCES['src/page.ts']}`);
  await reindexed();
  const config = join(mkdtempSync(join(tmpdir(), 'va-uses-prefix-')), 'gitconfig');
  writeFileSync(config, '[diff]\n\tsrcPrefix = old/\n\tdstPrefix = new/\n');

  const out = execFileSync(process.execPath, [BIN, 'ask', 'uses', '--name', 'format'], {
    cwd: root, encoding: 'utf8', env: { ...process.env, GIT_CONFIG_GLOBAL: config },
  });

  expect(out.split('\n').find((line) => line.startsWith('src/page.ts:'))).toBe('src/page.ts:4; used on lines 6, 10; no case ran line 10');
});
