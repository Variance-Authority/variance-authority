import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { runJanus } from './janus.js';

const git = (root: string, ...args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();

describe('`variance janus` under Rstest, whose Rspack resolves and reads source below Node, recorded', () => {
  let root: string;
  let notes: string[];
  const streams = { err: (text: string) => void notes.push(text) };
  const janusOn = (files: [string, ...string[]], ...run: [string, ...string[]]) => runJanus({ command: 'janus', since: 'base', files, run }, streams, root);

  beforeEach(() => {
    root = realpathSync(mkdtempSync(join(tmpdir(), 'va-janus-rstest-')));
    notes = [];
    git(root, 'init', '-q');
    git(root, 'config', 'user.email', 'a@b.c');
    git(root, 'config', 'user.name', 'a');
    writeFileSync(join(root, '.gitignore'), 'node_modules/\n');
    mkdirSync(join(root, 'src'));
  });

  /** Commit `files` over the checkout, a `null` deleting its path, and tag the commit `tag` when given. */
  const commit = (files: Record<string, string | null>, tag?: string) => {
    for (const [file, text] of Object.entries(files)) {
      if (text === null) rmSync(join(root, file));
      else writeFileSync(join(root, file), text);
    }
    git(root, 'add', '-A');
    git(root, 'commit', '-qm', tag ?? 'head');
    if (tag !== undefined) git(root, 'tag', '-f', tag);
  };

  /** Link Rstest into the checkout, and give the command that runs `src/value.test.js` under it, recorded when `recorded`, with Rstest's build cache on when `cached`. */
  const rstestRun = (recorded: boolean, cached = false) => {
    const required = createRequire(import.meta.url);
    const rstest = dirname(required.resolve('@rstest/core/package.json'));
    mkdirSync(join(root, 'node_modules', '@rstest'), { recursive: true });
    if (!existsSync(join(root, 'node_modules', '@rstest', 'core'))) symlinkSync(rstest, join(root, 'node_modules', '@rstest', 'core'));
    const config = `{ root: process.cwd(), include: ['src/value.test.js']${cached ? ', performance: { buildCache: true }' : ''} }`;
    const wrapped = recorded ? `withTestSelection(${config}, {})` : config;
    writeFileSync(join(root, 'rstest.config.mjs'), `${recorded ? `import { withTestSelection } from ${JSON.stringify(required.resolve('@variance-authority/sense/rstest'))};\n` : ''}export default ${wrapped};\n`);
    writeFileSync(join(root, 'package.json'), '{}\n');
    return [join(rstest, 'bin', 'rstest.js'), 'run', '--reporter=dot'] as const;
  };

  it('refuses an Rstest run whose build resolved a file the head added, of a kind its loader never sees, and names the file', async () => {
    const command = rstestRun(true);
    mkdirSync(join(root, 'src', 'data'), { recursive: true });
    const spec = "import { expect, test } from '@rstest/core';\nimport { value } from './data';\ntest('value', () => expect(value).toBeGreaterThan(0));\n";
    commit({ 'src/data/index.json': '{ "value": 1 }\n', 'src/value.test.js': spec, 'rstest.config.mjs': readFileSync(join(root, 'rstest.config.mjs'), 'utf8'), 'package.json': '{}\n' }, 'base');
    // Rspack resolves `./data` to a file before a folder, so the head's file shadows the base's, and the test passes on either.
    commit({ 'src/data.json': '{ "value": 2 }\n' });
    const exit = await janusOn(['src/data.json'], process.execPath, ...command);
    expect(notes.join('')).toContain('src/data.json');
    expect(exit).toBe(1);
  });

  it('leaves no build Rstest cached under a served text for a plain run to take as the file on disk', async () => {
    const command = rstestRun(true, true);
    // The test compares the value built with the file as Node reads it: served under janus, the disk's after it.
    const spec = "import { readFileSync } from 'node:fs';\nimport { expect, test } from '@rstest/core';\nimport { value } from './value';\ntest('value', () => expect(String(value)).toBe(/\\d+/.exec(readFileSync('src/value.js', 'utf8'))[0]));\n";
    commit({ 'src/value.js': 'export const value = 1;\n', 'src/value.test.js': spec, 'rstest.config.mjs': readFileSync(join(root, 'rstest.config.mjs'), 'utf8'), 'package.json': '{}\n' }, 'base');
    commit({ 'src/value.js': 'export const value = 2;\n' });
    const exit = await janusOn(['src/value.js'], process.execPath, ...command);
    expect(notes.join('')).toBe('');
    expect(exit).toBe(0);
    // The head's own test, against the head's file: a cached build of the base's text fails it.
    expect(() => execFileSync(process.execPath, command, { cwd: root, stdio: 'pipe' })).not.toThrow();
  });

  it('builds the served text under janus where a plain run before it cached the head\'s modules, an added one among them', async () => {
    const command = rstestRun(true, true);
    const spec = "import { expect, test } from '@rstest/core';\nimport { value } from './value';\ntest('value', () => expect(value).toBeGreaterThan(0));\n";
    commit({ 'src/value.js': 'export const value = 1;\n', 'src/value.test.js': spec, 'rstest.config.mjs': readFileSync(join(root, 'rstest.config.mjs'), 'utf8'), 'package.json': '{}\n' }, 'base');
    commit({ 'src/value.js': "export { value } from './more.js';\n", 'src/more.js': 'export const value = 2;\n' });
    // The head's run fills the cache with the head's modules, the added one among them.
    execFileSync(process.execPath, command, { cwd: root, stdio: 'pipe' });
    const exit = await janusOn(['src/value.js', 'src/more.js'], process.execPath, ...command);
    // The base's `value.js` imports nothing, so the added file is rightly never looked up; a cached build kept it and left `value.js` unread.
    expect(notes.join('')).not.toContain('src/value.js');
    expect(exit).toBe(0);
  });
});
