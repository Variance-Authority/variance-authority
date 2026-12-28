import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { recorded } from './select-local.fixture.js';

const cwd = process.cwd();

beforeEach(() => {
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-select-missing-cache-')));
});

afterEach(() => {
  process.chdir(cwd);
  vi.unstubAllEnvs();
});

const says = (name: string, value: string): string => `export function ${name}() {\n  return ${value};\n}\n`;

/**
 * A run made while a file of the commit was missing resolved what it imported differently. No text of
 * that file was observed, so the pass speaks for none: the test runs while the file is gone.
 */
describe('`variance select` after tests ran while a file of the commit was missing', () => {
  const FILE = 'src/config.ts';
  const FOLDER = 'src/config/index.ts';
  const configured = () => recorded({ [FILE]: says('config', "'file'"), [FOLDER]: says('config', "'folder'"), 'test/config.test.ts': "import '../src/config';\n" });
  const throughFile = { entered: { [FILE]: ['config'] } };
  const throughFolder = { entered: { [FOLDER]: ['config'] } };

  it('runs the test that passed over the folder, once the file that wins its import is back and edited', async () => {
    const repo = await configured();
    await repo.ran(['config'], throughFile);
    repo.edit({ [FILE]: null });
    expect(repo.runs()).toEqual(['config']);
    await repo.ran(['config'], throughFolder);
    expect(repo.runs()).toEqual(['config']);
    repo.edit({ [FILE]: says('config', "'file'") });
    expect(repo.runs()).toEqual([]);
    repo.edit({ [FILE]: says('config', "'broken'") });
    expect(repo.runs()).toEqual(['config']);
  });

  it('runs it also when the folder was edited before that run, and the edit stayed', async () => {
    const repo = await configured();
    await repo.ran(['config'], throughFile);
    repo.edit({ [FILE]: null, [FOLDER]: says('config', "'other'") });
    await repo.ran(['config'], throughFolder);
    expect(repo.runs()).toEqual(['config']);
    repo.edit({ [FILE]: says('config', "'broken'") });
    expect(repo.runs()).toEqual(['config']);
  });

  it('runs the test whose glob matches a file that was missing, once the file is back and edited', async () => {
    const [ONE, TWO] = ['src/plugins/one.ts', 'src/plugins/two.ts'];
    const repo = await recorded({ [ONE]: says('one', '1'), [TWO]: says('two', '2'), 'test/glob.test.ts': "const all = import.meta.glob('../src/plugins/*.ts', { eager: true });\n" });
    await repo.ran(['glob'], { entered: { [ONE]: ['one'], [TWO]: ['two'] } });
    repo.edit({ [ONE]: says('one', '3'), [TWO]: null });
    expect(repo.runs()).toEqual(['glob']);
    await repo.ran(['glob'], { entered: { [ONE]: ['one'] } });
    repo.edit({ [TWO]: says('two', '2') });
    expect(repo.runs()).toEqual(['glob']);
    repo.edit({ [TWO]: says('two', '4') });
    expect(repo.runs()).toEqual(['glob']);
  });
});

/** A pass says something of a test file only when every case of it ran. */
describe('`variance select` after part of a test file ran over an edit', () => {
  it('runs the file still, when one case of it passed and the run left the others', async () => {
    const repo = await recorded();
    repo.edit({ 'src/pad.ts': "import 'left-pad';\nexport const pad = 2;\n" });
    await repo.ran(['pad'], { complete: false });
    expect(repo.runs()).toEqual(['pad']);
    await repo.ran(['pad']);
    expect(repo.runs()).toEqual([]);
    await repo.ran(['pad'], { complete: false });
    expect(repo.runs()).toEqual(['pad']);
  });
});
