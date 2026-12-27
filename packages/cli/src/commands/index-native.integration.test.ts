/// <depends path="../bin.ts" />
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { digestString } from '@variance-authority/core/format';
import { sourceIndexPath } from '@variance-authority/sense/source-index';
import { INSTRUMENTATION_ID } from '@variance-authority/sense/instrument';
import { encodeAsSetExecutionIndex } from '@variance-authority/sense/execution';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { writeTestCoverage } from '@variance-authority/sense/coverage';
import { expect, it } from 'vitest';
import { checkout } from './ask-packages.fixture.js';

const manifest = new URL('../../package.json', import.meta.url);
const { bin } = JSON.parse(readFileSync(manifest, 'utf8')) as { bin: { variance: string } };
const executable = fileURLToPath(new URL(bin.variance, manifest));
const nodeEntry = fileURLToPath(new URL('../../dist/bin.js', import.meta.url));

it('builds, uses, and refreshes a published index from the package bin without Node on PATH', () => {
  const previous = process.cwd();
  const root = checkout();
  try {
    const { run, oracle } = commands(root);
    const built = run('index', '--wait');
    expect(built.status, built.stderr).toBe(0);
    expect(built.stdout).toContain('source index built');
    expect(built.stdout).toContain('code map:');
    expect(built.stdout).toContain('dependency lexicon:');
    expect(built.stdout).toContain('questions: published');
    const before = run('ask', 'symbol', '--name', 'greet', '--package', '@acme/lib');
    expect(before.status, before.stderr).toBe(0);
    expect(before.stdout).toContain("import { greet } from '@acme/lib';");
    const kept = run('index', '--wait');
    expect(kept.status, kept.stderr).toBe(0);
    expect(kept.stdout).toContain('questions: kept');
    const nodeKept = oracle('index', '--wait');
    expect(nodeKept.status, nodeKept.stderr).toBe(0);
    expect(nodeKept.stdout).toContain('questions: kept');
    const nodeAnswer = oracle('ask', 'symbol', '--name', 'greet', '--package', '@acme/lib');
    expect(nodeAnswer.status, nodeAnswer.stderr).toBe(0);
    expect(nodeAnswer.stdout).toBe(before.stdout);
    writeFileSync(join(root, 'packages/lib/src/greet.ts'),
      '/** The refreshed greeting. */\nexport function greet(name: string) { return name; }\n');
    const updated = run('index', '--wait', '--no-git');
    expect(updated.status, updated.stderr).toBe(0);
    expect(updated.stdout).toContain('source index updated');
    expect(updated.stdout).toContain('questions: published');
    const after = run('ask', 'symbol', '--name', 'greet', '--package', '@acme/lib');
    expect(after.status, after.stderr).toBe(0);
    expect(after.stdout).toContain('The refreshed greeting.');
  } finally {
    process.chdir(previous);
    rmSync(root, { recursive: true, force: true });
  }
});

it('finishes the index of a folder git does not keep, from either entry, and says the lexicon had no checkout to list', () => {
  const previous = process.cwd();
  const root = checkout();
  try {
    rmSync(join(root, '.git'), { recursive: true, force: true });
    const { run, oracle } = commands(root);
    for (const command of [run, oracle]) {
      const built = command('index', '--wait');
      expect(built.stdout).toContain('dependency lexicon: not prepared: git could not list the checkout');
      expect(built.status, built.stderr).toBe(0);
    }
  } finally {
    process.chdir(previous);
    rmSync(root, { recursive: true, force: true });
  }
});

it('keeps the index and fails, from either entry, when what `ask` answers from cannot be written', () => {
  const previous = process.cwd();
  const root = checkout();
  try {
    const at = sourceIndexPath(root);
    mkdirSync(`${at}.help.bin`, { recursive: true });
    const { run, oracle } = commands(root);
    for (const command of [run, oracle]) {
      const built = command('index', '--wait');
      expect(built.stdout).toContain(`, at ${at}\n`);
      expect(built.stdout).toContain('questions: not published: ');
      expect(built.status, built.stderr).toBe(2);
      // The next command that reads them is told too, and it is the only one told of a detached run.
      for (const wait of [['--wait'], []]) {
        command('index', ...wait);
        const asked = oracle('ask', 'uses', '--name', 'greet');
        expect(asked.stderr).toContain('could not make all `variance index` left to it: questions: not published: ');
        expect(asked.status, asked.stderr).toBe(2);
      }
    }
  } finally {
    process.chdir(previous);
    rmSync(root, { recursive: true, force: true });
  }
});

function commands(root: string, extra: Record<string, string> = {}) {
  const gitPath = join(root, 'node_modules', 'native-git-path');
  mkdirSync(gitPath, { recursive: true });
  const windows = process.platform === 'win32';
  const git = execFileSync(windows ? 'where.exe' : 'which', ['git'], { encoding: 'utf8' }).split(/\r?\n/u)[0]!;
  if (windows) copyFileSync(git, join(gitPath, 'git.exe'));
  else symlinkSync(git, join(gitPath, 'git'));
  const env = { ...process.env, CI: 'false', npm_config_user_agent: '', ...extra };
  return {
    run: (...args: string[]) => spawnSync(executable, args, {
      cwd: root, env: { ...env, PATH: gitPath }, encoding: 'utf8',
    }),
    oracle: (...args: string[]) => spawnSync(process.execPath, [nodeEntry, ...args], { cwd: root, env, encoding: 'utf8' }),
  };
}

it('publishes and keeps the journeys of a recorded suite without Node on PATH', async () => {
  const previous = process.cwd();
  const file = 'packages/lib/src/greet.ts';
  const test = 'packages/lib/src/greet.test.ts';
  const root = checkout({
    'variance.config.json': JSON.stringify({ suites: { unit: { kind: 'unit' }, integration: { kind: 'integration' } } }),
    [test]: "import { greet } from './greet.js';\ngreet('a');\n",
  });
  try {
    const recording = testCoverageFile(root, { suite: 'unit' });
    mkdirSync(dirname(recording), { recursive: true });
    await writeTestCoverage(recording, {
      version: 3,
      instrumentation: INSTRUMENTATION_ID,
      commit: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
      tests: [{ file: test, complete: true, preconditions: [] }],
      modules: [{ file, instrumented: true, sourceDigest: digestString(readFileSync(file, 'utf8')), blocks: [
        { ordinal: 0, kind: 'module', name: file, path: 'module', digest: digestString(file), startLine: 1, endLine: 3, source: true, testFiles: [test] },
      ] }],
    }, {
      index: encodeAsSetExecutionIndex({
        tests: [{ id: test, name: 'greets', file: test, stopped: false }],
        modules: [{ file, blocks: [
          { kind: 'function', name: 'greet', path: 'entry', startLine: 1, endLine: 3, source: true, crossings: [{ test: 0, distance: 0 }] },
        ] }],
      }),
    });
    const { run, oracle } = commands(root);
    const made = run('index', '--wait');
    expect(made.status, made.stderr).toBe(0);
    expect(made.stdout).toContain('journeys, suite unit: 1 case walked');
    expect(made.stdout).toContain('journeys, suite integration: not prepared: nothing is recorded at');
    const kept = run('index', '--wait');
    const expected = oracle('index', '--wait');
    expect(kept.status, kept.stderr).toBe(0);
    expect(expected.status, expected.stderr).toBe(0);
    const journeys = (out: string) => out.split('\n').filter((line) => line.startsWith('journeys'));
    expect(journeys(kept.stdout)).toEqual(journeys(expected.stdout));
    expect(kept.stdout).toContain('kept, because the recording, the index and the walk are the ones they were made from');
  } finally {
    process.chdir(previous);
    rmSync(root, { recursive: true, force: true });
  }
});

it('hands default indexing to a native worker that a following question can wait for', () => {
  const previous = process.cwd();
  const root = checkout();
  try {
    const { run } = commands(root);
    const indexed = run('index');
    expect(indexed.status, indexed.stderr).toBe(0);
    expect(indexed.stdout).toContain('source index built');
    expect(indexed.stdout).toMatch(/follow-ups: nothing has failed; process \d+ is still making/u);
    const answer = run('ask', 'symbol', '--name', 'greet', '--package', '@acme/lib');
    expect(answer.status, answer.stderr).toBe(0);
    expect(answer.stdout).toContain("import { greet } from '@acme/lib';");
  } finally {
    process.chdir(previous);
    rmSync(root, { recursive: true, force: true });
  }
});


it('hands the worker the listing it indexed, so the follow-ups list nothing again', () => {
  const previous = process.cwd();
  const root = checkout();
  try {
    const { run, oracle } = commands(root, { VARIANCE_AUTHORITY_INDEX_STAGES: '1' });
    for (const edit of [undefined, "export const greet = (name: string) => `hi ${name}`;\nexport const wave = 1;\n"]) {
      if (edit) writeFileSync(join(root, 'packages/lib/src/greet.ts'), edit);
      const indexed = run('index', '--wait');
      expect(indexed.status, indexed.stderr).toBe(0);
      expect(indexed.stdout).toContain('code map:');
      expect(indexed.stdout).toContain('questions: published');
      const stages = indexed.stderr.split('\n').filter((line) => line.startsWith('variance stage '));
      expect(stages.filter((line) => line.startsWith('variance stage listing:'))).toHaveLength(1);
      expect(stages.filter((line) => line.startsWith('variance stage index/source:'))).toHaveLength(1);
      expect(stages.some((line) => line.startsWith('variance stage index/map:'))).toBe(true);
      const handed = oracle('ask', 'orient');
      expect(handed.status, handed.stderr).toBe(0);
      const listed = oracle('index', '--wait');
      expect(listed.status, listed.stderr).toBe(0);
      expect(listed.stdout).toContain('questions: kept');
      const relisted = oracle('ask', 'orient');
      expect(relisted.stdout).toBe(handed.stdout);
    }
    const answer = run('ask', 'symbol', '--name', 'wave', '--package', '@acme/lib');
    expect(answer.status, answer.stderr).toBe(0);
    expect(answer.stdout).toContain('wave');
  } finally {
    process.chdir(previous);
    rmSync(root, { recursive: true, force: true });
  }
});

it('seeds a linked worktree index from the primary checkout without Node on PATH', () => {
  const previous = process.cwd();
  const root = checkout();
  const worktree = join(root, '.git', 'linked');
  try {
    const primary = commands(root).run('index', '--wait');
    expect(primary.status, primary.stderr).toBe(0);
    execFileSync('git', ['worktree', 'add', '--detach', worktree], { stdio: 'pipe' });
    const { run } = commands(worktree);
    const indexed = run('index', '--wait');
    expect(indexed.status, indexed.stderr).toBe(0);
    expect(indexed.stdout).toContain(`source index built from the one at ${sourceIndexPath(root)}:`);
    expect(indexed.stdout).toContain(`0 read again, at ${sourceIndexPath(worktree)}`);
    const answer = run('ask', 'symbol', '--name', 'greet', '--package', '@acme/lib');
    expect(answer.status, answer.stderr).toBe(0);
    expect(answer.stdout).toContain("import { greet } from '@acme/lib';");
  } finally {
    process.chdir(previous);
    rmSync(root, { recursive: true, force: true });
  }
});

// Each checkout keeps its default cache inside it, so the parses the first worktree read are in its store alone.
it("seeds a linked worktree index from another worktree's, whose cache is its own, without Node on PATH", () => {
  const previous = process.cwd();
  const cache = process.env['VARIANCE_AUTHORITY_CACHE'];
  delete process.env['VARIANCE_AUTHORITY_CACHE'];
  const root = checkout();
  const [first, second] = ['first', 'second'].map((name) => join(root, '.git', name));
  try {
    for (const at of [first!, second!]) execFileSync('git', ['worktree', 'add', '--detach', at], { stdio: 'pipe' });
    const built = commands(first!).run('index', '--wait');
    expect(built.status, built.stderr).toBe(0);
    const indexed = commands(second!).run('index', '--wait');
    expect(indexed.status, indexed.stderr).toBe(0);
    expect(indexed.stdout).toContain(`source index built from the one at ${sourceIndexPath(first!)}:`);
    expect(indexed.stdout).toContain(`0 read again, at ${sourceIndexPath(second!)}`);
  } finally {
    if (cache !== undefined) process.env['VARIANCE_AUTHORITY_CACHE'] = cache;
    process.chdir(previous);
    rmSync(root, { recursive: true, force: true });
  }
});

it('publishes a pnpm workspace with recursive member globs and a YAML package manifest without Node on PATH', () => {
  const previous = process.cwd();
  const root = checkout({
    'package.json': JSON.stringify({ private: true }),
    'pnpm-workspace.yaml': '"packages": [apps/**, "!apps/excluded"]\n',
    'apps/tools/inventory/package.yaml': 'name: "@acme/inventory"\nexports:\n  ".": "./src/index.ts"\n',
    'apps/tools/inventory/src/index.ts': 'export const inventory = 1;\n',
    'apps/excluded/package.json': JSON.stringify({ name: '@acme/excluded', main: 'src/index.ts' }),
    'apps/excluded/src/index.ts': 'export const excluded = 1;\n',
  });
  try {
    const { run, oracle } = commands(root);
    const indexed = run('index', '--wait');
    expect(indexed.status, indexed.stderr).toBe(0);
    expect(indexed.stdout).toContain('questions: published');
    const nodeKept = oracle('index', '--wait');
    expect(nodeKept.status, nodeKept.stderr).toBe(0);
    expect(nodeKept.stdout).toContain('questions: kept');
    const answer = run('ask', 'packages');
    expect(answer.status, answer.stderr).toBe(0);
    expect(answer.stdout).toContain('@acme/inventory');
    expect(answer.stdout).not.toContain('@acme/excluded');
  } finally {
    process.chdir(previous);
    rmSync(root, { recursive: true, force: true });
  }
});
