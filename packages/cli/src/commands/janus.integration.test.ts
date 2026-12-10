import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { main } from '../bin.js';
import { EXIT_OPERATOR } from '../exit.js';
import { runJanus } from './janus.js';

const git = (root: string, ...args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();

/** Every tracked and untracked file's content, so a run that wrote the checkout shows. */
const snapshot = (root: string) => git(root, 'ls-files', '-co', '--exclude-standard').split('\n').map((file) => `${file}\n${readFileSync(join(root, file), 'utf8')}`);

/** Run `body` with `vars` in the environment, which the command janus starts inherits. */
async function withEnv<T>(vars: Record<string, string>, body: () => Promise<T>): Promise<T> {
  const before = Object.fromEntries(Object.keys(vars).map((key) => [key, process.env[key]]));
  Object.assign(process.env, vars);
  try {
    return await body();
  } finally {
    for (const [key, value] of Object.entries(before)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

const nodeTest = (out: string, ...files: string[]) => [process.execPath, '--test', '--test-reporter=spec', `--test-reporter-destination=${out}`, ...files];

/** `node:test` run on the files it is given, reporting to a file. */
const runner = [
  "import { createWriteStream } from 'node:fs';",
  "import { run } from 'node:test';",
  "import { spec } from 'node:test/reporters';",
  'const [out, ...files] = process.argv.slice(2);',
  'const stream = run({ files });',
  "stream.on('test:fail', () => (process.exitCode = 1));",
  'stream.compose(new spec()).pipe(createWriteStream(out));',
  '',
].join('\n');

describe('`variance janus`: the base tests on the head code, in place', () => {
  let root: string;
  let notes: string[];
  let out: string;
  const streams = { err: (text: string) => void notes.push(text) };
  const janusOn = (files: [string, ...string[]], ...run: [string, ...string[]]) => runJanus({ command: 'janus', since: 'base', files, run }, streams, root);
  const janus = (...run: [string, ...string[]]) => janusOn(['src/value.test.js'], ...run);

  beforeEach(() => {
    root = realpathSync(mkdtempSync(join(tmpdir(), 'va-janus-')));
    out = join(realpathSync(mkdtempSync(join(tmpdir(), 'va-janus-out-'))), 'report');
    notes = [];
    git(root, 'init', '-q');
    git(root, 'config', 'user.email', 'a@b.c');
    git(root, 'config', 'user.name', 'a');
    writeFileSync(join(root, '.gitignore'), 'node_modules/\n');
    mkdirSync(join(root, 'src'));
    writeFileSync(join(root, 'src', 'value.js'), 'module.exports = { value: 1, kept: 7 };\n');
    writeFileSync(join(root, 'src', 'value.test.js'), [
      "const { test } = require('node:test');",
      "const assert = require('node:assert');",
      "const { value, kept } = require('./value');",
      "test('value is one', () => assert.equal(value, 1));",
      "test('kept is seven', () => assert.equal(kept, 7));",
      '',
    ].join('\n'));
    writeFileSync(join(root, 'src', 'gone.test.js'), "require('node:test')('only the base has me', () => {});\n");
    writeFileSync(join(root, 'run.mjs'), runner);
    git(root, 'add', '.');
    git(root, 'commit', '-qm', 'base');
    git(root, 'tag', 'base');
    // The head: the code changed, its test was rewritten to agree, one test was deleted and one added.
    writeFileSync(join(root, 'src', 'value.js'), 'module.exports = { value: 2, kept: 7 };\n');
    writeFileSync(join(root, 'src', 'value.test.js'), readFileSync(join(root, 'src', 'value.test.js'), 'utf8').replace("'value is one', () => assert.equal(value, 1)", "'value is two', () => assert.equal(value, 2)"));
    rmSync(join(root, 'src', 'gone.test.js'));
    writeFileSync(join(root, 'src', 'new.test.js'), "require('node:test')('only the head has me', () => {});\n");
    git(root, 'add', '-A');
    git(root, 'commit', '-qm', 'head');
  });

  it('runs the base test on the head code, and its exit is the run\'s', async () => {
    const before = snapshot(root);
    const exit = await janus(process.execPath, 'run.mjs', out, 'src/value.test.js');
    const report = readFileSync(out, 'utf8');
    expect(report).toContain('value is one');
    expect(report).not.toContain('value is two');
    expect(report).toMatch(/✔ kept is seven/);
    expect(report).toMatch(/✖ value is one/);
    expect(exit).toBe(1);
    expect(snapshot(root)).toEqual(before);
  });

  it('serves the `node --test` CLI, whose files the head holds', async () => {
    const exit = await janus(...nodeTest(out, 'src/value.test.js'));
    expect(readFileSync(out, 'utf8')).toMatch(/✖ value is one/);
    expect(notes.join('')).toBe('');
    expect(exit).toBe(1);
  });

  it('rolls back only the files it is given: a test the head added runs as the head has it', async () => {
    const exit = await janus(process.execPath, 'run.mjs', out, 'src/value.test.js', 'src/new.test.js');
    const report = readFileSync(out, 'utf8');
    expect(report).toMatch(/✔ only the head has me/);
    expect(report).toMatch(/✖ value is one/);
    expect(notes.join('')).toBe('');
    expect(exit).toBe(1);
  });

  it('rolls back a file named through a symlink, at the path its runner reads', async () => {
    symlinkSync(join(root, 'src'), join(root, 'linked'));
    const exit = await janusOn(['linked/value.test.js'], process.execPath, 'run.mjs', out, 'src/value.test.js');
    expect(readFileSync(out, 'utf8')).toMatch(/✖ value is one/);
    expect(notes.join('')).toBe('');
    expect(exit).toBe(1);
  });

  it('fails a run that never read a file it was served, and names it', async () => {
    const exit = await janus(process.execPath, '-e', '');
    expect(exit).toBe(1);
    expect(notes.join('')).toContain('src/value.test.js');
  });

  it('serves a runner that starts its tests in workers: Vitest', async () => {
    const vitest = dirname(createRequire(import.meta.url).resolve('vitest/package.json'));
    root = realpathSync(mkdtempSync(join(tmpdir(), 'va-janus-vitest-')));
    git(root, 'init', '-q');
    git(root, 'config', 'user.email', 'a@b.c');
    git(root, 'config', 'user.name', 'a');
    writeFileSync(join(root, '.gitignore'), 'node_modules/\n');
    writeFileSync(join(root, 'package.json'), '{ "type": "module" }\n');
    mkdirSync(join(root, 'node_modules'));
    symlinkSync(vitest, join(root, 'node_modules', 'vitest'));
    const spec = (value: number) => `import { expect, test } from 'vitest';\nimport { value } from './value.js';\ntest('value is ${value}', () => expect(value).toBe(${value}));\n`;
    writeFileSync(join(root, 'value.js'), 'export const value = 1;\n');
    writeFileSync(join(root, 'value.test.js'), spec(1));
    git(root, 'add', '.');
    git(root, 'commit', '-qm', 'base');
    git(root, 'tag', 'base');
    writeFileSync(join(root, 'value.js'), 'export const value = 2;\n');
    writeFileSync(join(root, 'value.test.js'), spec(2));
    git(root, 'commit', '-qam', 'head');
    const exit = await janusOn(['value.test.js'], process.execPath, join(vitest, 'vitest.mjs'), 'run', '--root', root, '--reporter=json', `--outputFile=${out}`);
    const report = JSON.parse(readFileSync(out, 'utf8')) as { testResults: { assertionResults: { title: string; status: string }[] }[] };
    expect(report.testResults.flatMap((file) => file.assertionResults.map(({ title, status }) => `${status} ${title}`))).toEqual(['failed value is 1']);
    expect(exit).not.toBe(0);
  });

  it('serves Jest as it runs by default', async () => {
    const jest = dirname(createRequire(import.meta.url).resolve('jest/package.json'));
    for (const file of ['value.test.js', 'gone.test.js', 'new.test.js']) rmSync(join(root, 'src', file), { force: true });
    rmSync(join(root, 'run.mjs'));
    writeFileSync(join(root, 'package.json'), '{}\n');
    git(root, 'add', '-A');
    git(root, 'commit', '-qm', 'jest');
    git(root, 'tag', '-f', 'base');
    writeFileSync(join(root, 'src', 'value.test.js'), "const { value } = require('./value');\ntest('value is one', () => expect(value).toBe(1));\n");
    git(root, 'add', '-A');
    git(root, 'commit', '-qm', 'base for jest');
    git(root, 'tag', '-f', 'base');
    writeFileSync(join(root, 'src', 'value.test.js'), "const { value } = require('./value');\ntest('value is two', () => expect(value).toBe(2));\n");
    git(root, 'commit', '-qam', 'head for jest');
    const exit = await janus(process.execPath, join(jest, 'bin', 'jest.js'), `--rootDir=${root}`, '--ci', '--json', `--outputFile=${out}`);
    const report = JSON.parse(readFileSync(out, 'utf8')) as { testResults: { assertionResults: { title: string; status: string }[] }[] };
    expect(report.testResults.flatMap((file) => file.assertionResults.map(({ title, status }) => `${status} ${title}`)).sort()).toEqual(['failed value is one']);
    expect(exit).not.toBe(0);
  });

  it('serves Playwright Test', async () => {
    const playwright = dirname(createRequire(import.meta.url).resolve('@playwright/test/package.json'));
    const spec = (value: string, expected: number) => `const { test, expect } = require('@playwright/test');\nconst { value } = require('./value');\ntest('value is ${value}', () => expect(value).toBe(${expected}));\n`;
    mkdirSync(join(root, 'node_modules', '@playwright'), { recursive: true });
    symlinkSync(playwright, join(root, 'node_modules', '@playwright', 'test'));
    writeFileSync(join(root, 'package.json'), '{}\n');
    writeFileSync(join(root, 'src', 'value.spec.js'), spec('one', 1));
    git(root, 'add', '-A');
    git(root, 'commit', '-qm', 'base for playwright');
    git(root, 'tag', '-f', 'base');
    writeFileSync(join(root, 'src', 'value.spec.js'), spec('two', 2));
    git(root, 'commit', '-qam', 'head for playwright');
    const exit = await withEnv({ PLAYWRIGHT_JSON_OUTPUT_NAME: out }, () => janusOn(['src/value.spec.js'], process.execPath, join(playwright, 'cli.js'), 'test', 'src/value.spec.js', '--reporter=json'));
    const report = JSON.parse(readFileSync(out, 'utf8')) as { suites: { specs: { title: string; ok: boolean }[] }[] };
    expect(report.suites.flatMap((suite) => suite.specs.map(({ title, ok }) => `${ok ? 'passed' : 'failed'} ${title}`))).toEqual(['failed value is one']);
    expect(notes.join('')).toBe('');
    expect(exit).not.toBe(0);
  });

  it('fails every run under Rstest, which reads test files through Rspack, as unread', async () => {
    const rstest = dirname(createRequire(import.meta.url).resolve('@rstest/core/package.json'));
    const spec = (value: string, expected: number) => `import { expect, test } from '@rstest/core';\nimport { value } from './value';\ntest('value is ${value}', () => expect(value).toBe(${expected}));\n`;
    mkdirSync(join(root, 'node_modules', '@rstest'), { recursive: true });
    symlinkSync(rstest, join(root, 'node_modules', '@rstest', 'core'));
    writeFileSync(join(root, 'package.json'), '{}\n');
    writeFileSync(join(root, 'src', 'value.test.js'), spec('one', 1));
    git(root, 'add', '-A');
    git(root, 'commit', '-qm', 'base for rstest');
    git(root, 'tag', '-f', 'base');
    writeFileSync(join(root, 'src', 'value.test.js'), spec('two', 2));
    git(root, 'commit', '-qam', 'head for rstest');
    const command = [join(rstest, 'bin', 'rstest.js'), 'run', '--root', root, '--reporter=dot', 'src/value.test.js'];
    // The head's test passes, so the run's failure is janus's: the base was served and never read.
    execFileSync(process.execPath, command, { cwd: root, stdio: 'ignore' });
    const exit = await janus(process.execPath, ...command);
    expect(notes.join('')).toContain('src/value.test.js');
    expect(exit).toBe(1);
  });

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
  const valueSpec = (expected: number) => `import { expect, test } from '@rstest/core';\nimport { value } from './value';\ntest('value', () => expect(value).toBe(${expected}));\n`;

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
  const sumTest = (sum: string) => `const { test } = require('node:test');\nconst assert = require('node:assert');\ntest('sum is two', () => assert.equal(require('./${sum}'), 2));\n`;

  /** A script that runs `vite build` over `src/label.js`, with the probes' plugin when it is given `probes`, and writes its chunks to its first argument. */
  const viteBuild = () => {
    const required = createRequire(import.meta.url);
    const selection = dirname(required.resolve('@variance-authority/sense/probes-loader'));
    return [
      `import { build } from ${JSON.stringify(required.resolve('vite'))};`,
      `import { testSelectionProbes } from ${JSON.stringify(join(selection, 'probes.js'))};`,
      "import { writeFileSync } from 'node:fs';",
      'const [out, probes] = process.argv.slice(2);',
      'const root = process.cwd();',
      "const output = await build({ root, configFile: false, logLevel: 'silent', plugins: probes === 'probes' ? [testSelectionProbes({ root })] : [], build: { write: false, minify: false, rollupOptions: { input: 'src/label.js' } } });",
      "writeFileSync(out, (Array.isArray(output) ? output : [output])[0].output.filter((file) => file.type === 'chunk').map((file) => file.code).join('\\n'));",
      '',
    ].join('\n');
  };

  it('serves `vite build`, whose bundler reads source below Node, through the probes\' plugin', async () => {
    commit({ 'src/label.js': "console.log('base');\n", 'build.mjs': viteBuild() }, 'base');
    commit({ 'src/label.js': "console.log('head');\n" });
    const exit = await janusOn(['src/label.js'], process.execPath, 'build.mjs', out, 'probes');
    expect(readFileSync(out, 'utf8')).toContain('console.log("base")');
    expect(notes.join('')).toBe('');
    expect(exit).toBe(0);
  });

  it('fails a `vite build` without the probes\' plugin as unread where the texts differ only on a comment, which no region sits on', async () => {
    commit({ 'src/label.js': "// base\nconsole.log('same');\n", 'build.mjs': viteBuild() }, 'base');
    commit({ 'src/label.js': "// head\nconsole.log('same');\n" });
    const exit = await janusOn(['src/label.js'], process.execPath, 'build.mjs', out);
    expect(notes.join('')).toContain('src/label.js');
    expect(exit).toBe(1);
  });

  it('refuses a `vite build` that globbed for a file the head added, and names the file', async () => {
    const glob = "for (const part of Object.values(import.meta.glob('./part-*.js', { eager: true }))) console.log(part.name);\n";
    commit({ 'src/label.js': glob, 'src/part-kept.js': "export const name = 'kept';\n", 'build.mjs': viteBuild() }, 'base');
    commit({ 'src/part-added.js': "export const name = 'added';\n" });
    const exit = await janusOn(['src/part-added.js'], process.execPath, 'build.mjs', out, 'probes');
    expect(existsSync(out)).toBe(false);
    expect(notes.join('')).toContain('src/part-added.js');
    expect(exit).toBe(1);
  });

  it('fails a `vite build` without the probes\' plugin, which compiled the file on disk, as unread', async () => {
    commit({ 'src/label.js': "console.log('base');\n", 'build.mjs': viteBuild() }, 'base');
    commit({ 'src/label.js': "console.log('head');\n" });
    const exit = await janusOn(['src/label.js'], process.execPath, 'build.mjs', out);
    expect(readFileSync(out, 'utf8')).toContain('console.log("head")');
    expect(notes.join('')).toContain('src/label.js');
    expect(exit).toBe(1);
  });

  it('serves a file the head deleted at its base text, so the base importer that reads it runs', async () => {
    commit({ 'src/one.js': 'module.exports = 1;\n', 'src/sum.js': "module.exports = require('./one') + 1;\n", 'src/sum.test.js': sumTest('sum') }, 'base');
    commit({ 'src/one.js': null, 'src/sum.js': 'module.exports = 3;\n' });
    const before = snapshot(root);
    const exit = await janusOn(['src/sum.js', 'src/one.js'], process.execPath, 'run.mjs', out, 'src/sum.test.js');
    expect(readFileSync(out, 'utf8')).toMatch(/✔ sum is two/);
    expect(exit).toBe(0);
    expect(notes.join('')).toBe('Rolled back where one side lacks the file:\n  src/one.js: deleted since `base`, served at its text there\n');
    expect(snapshot(root)).toEqual(before);
  });

  it('serves a deleted file to an `import`, a CommonJS one included, as to a `require`', async () => {
    const test = "import { test } from 'node:test';\nimport assert from 'node:assert';\nimport sum from './sum.mjs';\ntest('sum is two', () => assert.equal(sum, 2));\n";
    const sum = "import one from './one.mjs';\nimport two from './two.cjs';\nexport default one + two - 1;\n";
    commit({ 'src/one.mjs': 'export default 1;\n', 'src/two.cjs': 'module.exports = 2;\n', 'src/sum.mjs': sum, 'src/sum.test.mjs': test }, 'base');
    commit({ 'src/one.mjs': null, 'src/two.cjs': null, 'src/sum.mjs': 'export default 3;\n' });
    const exit = await janusOn(['src/sum.mjs', 'src/one.mjs', 'src/two.cjs'], process.execPath, 'run.mjs', out, 'src/sum.test.mjs');
    expect(readFileSync(out, 'utf8')).toMatch(/✔ sum is two/);
    expect(exit).toBe(0);
  });

  it('hides a file the head added, so a base importer that looks it up finds nothing, and names the lookup', async () => {
    const optional = "let extra = 0;\ntry { extra = require('./extra'); } catch (error) { if (error.code !== 'MODULE_NOT_FOUND') throw error; }\nmodule.exports = 2 + extra;\n";
    commit({ 'src/sum.js': optional, 'src/sum.test.js': sumTest('sum') }, 'base');
    commit({ 'src/extra.js': 'module.exports = 1;\n', 'src/sum.js': "module.exports = 2 + require('./extra');\n" });
    const exit = await janusOn(['src/sum.js', 'src/extra.js'], process.execPath, 'run.mjs', out, 'src/sum.test.js');
    expect(readFileSync(out, 'utf8')).toMatch(/✔ sum is two/);
    expect(exit).toBe(0);
    expect(notes.join('')).toBe('Rolled back where one side lacks the file:\n  src/extra.js: added since `base`, hidden, and looked up as absent\n');
  });

  it('rolls back a rename: the base name is served where the head name is hidden, so a `require` finds the base file', async () => {
    commit({ 'src/one.js': 'module.exports = 1;\n', 'src/sum.js': "module.exports = require('./one') + 1;\n", 'src/sum.test.js': sumTest('sum') }, 'base');
    commit({ 'src/one.js': null, 'src/one.json': '3\n' });
    const exit = await janusOn(['src/one.js', 'src/one.json'], process.execPath, 'run.mjs', out, 'src/sum.test.js');
    expect(readFileSync(out, 'utf8')).toMatch(/✔ sum is two/);
    expect(exit).toBe(0);
  });

  it('resolves past a hidden file to the next file `require` would have tried at the base', async () => {
    commit({ 'src/config.json': '{ "v": 2 }\n', 'src/sum.js': "module.exports = require('./config').v;\n", 'src/sum.test.js': sumTest('sum') }, 'base');
    commit({ 'src/config.js': 'module.exports = { v: 3 };\n' });
    const exit = await janusOn(['src/config.js'], process.execPath, 'run.mjs', out, 'src/sum.test.js');
    expect(readFileSync(out, 'utf8')).toMatch(/✔ sum is two/);
    expect(exit).toBe(0);
  });

  it('resolves to a deleted file the base would have found before one the checkout still holds', async () => {
    commit({ 'src/config.js': 'module.exports = { v: 2 };\n', 'src/config.json': '{ "v": 3 }\n', 'src/sum.js': "module.exports = require('./config').v;\n", 'src/sum.test.js': sumTest('sum') }, 'base');
    commit({ 'src/config.js': null });
    const exit = await janusOn(['src/config.js'], process.execPath, 'run.mjs', out, 'src/sum.test.js');
    expect(readFileSync(out, 'utf8')).toMatch(/✔ sum is two/);
    expect(exit).toBe(0);
  });

  it('serves the base text through a descriptor and a stream, of a deleted file and of an edited one', async () => {
    const probe = [
      "const fs = require('node:fs');",
      "const viaDescriptor = (file) => { const fd = fs.openSync(file); try { return fs.readFileSync(fd, 'utf8'); } finally { fs.closeSync(fd); } };",
      "const viaStream = (file) => new Promise((done, fail) => { let text = ''; fs.createReadStream(file, 'utf8').on('data', (chunk) => (text += chunk)).on('end', () => done(text)).on('error', fail); });",
      "const viaPromise = (file) => fs.promises.open(file).then(async (handle) => { try { return await handle.readFile('utf8'); } finally { await handle.close(); } });",
      "const gone = 'src/gone.test.js', value = 'src/value.js';",
      "const base = { [gone]: \"require('node:test')('only the base has me', () => {});\\n\", [value]: 'module.exports = { value: 1, kept: 7 };\\n' };",
      '// An open is not noted as a read, so each file is also read whole, which is.',
      'for (const file of [gone, value]) fs.readFileSync(file);',
      "Promise.all([gone, value].flatMap((file) => [viaDescriptor(file), viaStream(file), viaPromise(file)].map((text) => Promise.resolve(text).then((read) => read === base[file]))))",
      "  .then((all) => { process.exitCode = all.every(Boolean) ? 0 : 5; }, () => { process.exitCode = 6; });",
    ].join('\n');
    expect(await janusOn(['src/gone.test.js', 'src/value.js'], process.execPath, '-e', probe)).toBe(0);
  });

  it('gives a deleted file the format Node gives its base text: ES module syntax in a package with no `type`', async () => {
    const test = "import { test } from 'node:test';\nimport assert from 'node:assert';\nimport two from './two.js';\ntest('sum is two', () => assert.equal(two, 2));\n";
    commit({ 'package.json': '{ "name": "typeless" }\n', 'src/two.js': 'export default 2;\n', 'src/sum.test.mjs': test }, 'base');
    commit({ 'src/two.js': null });
    const exit = await janusOn(['src/two.js'], process.execPath, 'run.mjs', out, 'src/sum.test.mjs');
    expect(readFileSync(out, 'utf8')).toMatch(/✔ sum is two/);
    expect(exit).toBe(0);
  });

  it('fails a Vitest run whose deleted module Vite resolves below `fs`, and names it unread', async () => {
    const vitest = dirname(createRequire(import.meta.url).resolve('vitest/package.json'));
    mkdirSync(join(root, 'node_modules'));
    symlinkSync(vitest, join(root, 'node_modules', 'vitest'));
    const spec = "import { expect, test } from 'vitest';\nimport sum from './sum.js';\ntest('sum is two', () => expect(sum).toBe(2));\n";
    for (const file of ['value.js', 'value.test.js', 'gone.test.js', 'new.test.js']) rmSync(join(root, 'src', file), { force: true });
    commit({ 'run.mjs': null, 'package.json': '{ "type": "module" }\n', 'src/one.js': 'export default 1;\n', 'src/sum.js': "import one from './one.js';\nexport default one + 1;\n", 'src/sum.test.js': spec }, 'base');
    commit({ 'src/one.js': null, 'src/sum.js': 'export default 3;\n' });
    const exit = await janusOn(['src/sum.js', 'src/one.js'], process.execPath, join(vitest, 'vitest.mjs'), 'run', '--root', root, '--reporter=json', `--outputFile=${out}`);
    // Vite 8 resolves in Rust, so the deleted file is never found, never read, and the run names it.
    expect(notes.join('')).toContain('no process read this file as of `base`');
    expect(notes.join('')).toContain('  src/one.js\n');
    expect(exit).toBe(1);
  });

  it('fails an `import` of a hidden file as Node fails one of a missing file', async () => {
    const probe = "import('./src/new.test.js').catch((error) => { process.exitCode = error.code === 'ERR_MODULE_NOT_FOUND' ? 0 : 5; });";
    expect(await janusOn(['src/new.test.js'], process.execPath, '-e', probe)).toBe(0);
  });

  it('hides an added file from `fs` as well: it does not exist, and a stat or a read of it fails as of a missing file', async () => {
    const probe = [
      "const fs = require('node:fs');",
      "const file = 'src/new.test.js';",
      "const missing = (call) => { try { call(); return false; } catch (error) { return error.code === 'ENOENT'; } };",
      'const hidden = !fs.existsSync(file) && missing(() => fs.statSync(file)) && missing(() => fs.readFileSync(file)) && missing(() => fs.accessSync(file)) && missing(() => fs.openSync(file)) && fs.statSync(file, { throwIfNoEntry: false }) === undefined && !fs.readdirSync(\'src\').includes(\'new.test.js\');',
      'process.exitCode = hidden ? 0 : 5;',
    ].join('\n');
    expect(await janusOn(['src/new.test.js'], process.execPath, '-e', probe)).toBe(0);
  });

  it('serves a deleted file to `fs` as a file: it exists, stats, resolves and is listed in its folder', async () => {
    const probe = [
      "const fs = require('node:fs');",
      "const file = require('node:path').resolve('src/gone.test.js');",
      "const text = fs.readFileSync(file, 'utf8');",
      "const listed = (entries) => entries.some((entry) => (entry.name ?? entry) === 'gone.test.js');",
      'const served = fs.existsSync(file) && fs.statSync(file).isFile() && fs.lstatSync(file).size === text.length && fs.accessSync(file) === undefined',
      "  && fs.realpathSync(file) === file && fs.realpathSync.native(file) === file && listed(fs.readdirSync('src')) && listed(fs.readdirSync('src', { withFileTypes: true }));",
      "fs.promises.stat(file).then((stats) => fs.stat(file, (error, again) => { process.exitCode = served && stats.isFile() && !error && again.isFile() ? 0 : 5; }));",
    ].join('\n');
    expect(await janusOn(['src/gone.test.js'], process.execPath, '-e', probe)).toBe(0);
  });

  it('hides an added file from the callback and promise forms of `fs` too', async () => {
    const probe = [
      "const fs = require('node:fs');",
      "const file = 'src/new.test.js';",
      "fs.promises.readFile(file).catch((error) => error.code).then((code) => fs.stat(file, (error) => fs.readFile(file, (again) => {",
      "  process.exitCode = code === 'ENOENT' && error.code === 'ENOENT' && again.code === 'ENOENT' ? 0 : 5;",
      '})));',
    ].join('\n');
    expect(await janusOn(['src/new.test.js'], process.execPath, '-e', probe)).toBe(0);
  });

  it('hides an added file from a stream and a promised `open`', async () => {
    const probe = [
      "const fs = require('node:fs');",
      "const file = 'src/new.test.js';",
      "fs.promises.open(file).catch((error) => error.code).then((code) => fs.createReadStream(file).on('error', (error) => {",
      "  process.exitCode = code === 'ENOENT' && error.code === 'ENOENT' ? 0 : 5;",
      "}).on('data', () => (process.exitCode = 6)));",
    ].join('\n');
    expect(await janusOn(['src/new.test.js'], process.execPath, '-e', probe)).toBe(0);
  });

  it('names a hidden file no process looked up, without failing the run: nothing shows it was hidden', async () => {
    expect(await janusOn(['src/new.test.js'], process.execPath, '-e', '')).toBe(0);
    expect(notes.join('')).toBe('Rolled back where one side lacks the file:\n  src/new.test.js: added since `base`, hidden, and never looked up, so nothing shows the run missed it\n');
  });

  it('fails a run that never read a deleted file it was served, as any unread file', async () => {
    expect(await janusOn(['src/gone.test.js'], process.execPath, '-e', '')).toBe(1);
    expect(notes.join('')).toContain('no process read this file as of `base`');
    expect(notes.join('')).toContain('  src/gone.test.js\n');
  });

  it('refuses a file neither side holds, a folder, and a file deleted with its folder, as the operator\'s error', async () => {
    await expect(janusOn(['src/never.js'], process.execPath, '-e', '')).rejects.toThrow('`src/never.js` is in neither the checkout nor `base`');
    await expect(janusOn(['src'], process.execPath, '-e', '')).rejects.toThrow('`src` is not a file in the checkout');
    mkdirSync(join(root, 'lib'));
    commit({ 'lib/one.js': 'module.exports = 1;\n' }, 'base');
    commit({ 'lib/one.js': null });
    rmSync(join(root, 'lib'), { recursive: true });
    await expect(janusOn(['lib/one.js'], process.execPath, '-e', '')).rejects.toThrow('`lib/one.js` was deleted with its folder');
  });

  it('refuses a command that cannot be started, as the operator\'s error', async () => {
    await expect(janus('va-no-such-command')).rejects.toThrow('`va-no-such-command` could not be started');
  });

  it('answers the command\'s exit, from the command line', async () => {
    const cwd = process.cwd();
    process.chdir(root);
    try {
      expect(await main(['janus', '--since', 'HEAD', '--file', 'src/value.test.js', '--', process.execPath, '-e', 'process.exitCode = 3'], { out: () => {}, err: streams.err })).toBe(3);
    } finally {
      process.chdir(cwd);
    }
  });

  it('refuses a ref git cannot read, from the command line', async () => {
    const err: string[] = [];
    const exit = await main(['janus', '--since', 'va-no-such-ref', '--file', 'src/value.test.js', '--', process.execPath, '-e', ''], { out: () => {}, err: (text: string) => void err.push(text) });
    expect(err.join('')).toContain('`--since va-no-such-ref` could not be read');
    expect(exit).toBe(EXIT_OPERATOR);
  });

});
