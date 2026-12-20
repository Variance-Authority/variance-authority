import { execFileSync } from 'node:child_process';
import { existsSync, rmSync, writeFileSync } from 'node:fs';
import { chmod, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { workingTreeChanges } from '../working-tree-changes.js';
import { newRun, removeSeamModules, reopenRun, writeSeamModule } from './selection-run.js';
import storyRuns from './story-run.cjs';

// Where another run steps in between two steps of this one: before a file is
// written, or after one is removed. Pass-through otherwise.
const between = vi.hoisted(() => ({
  beforeWrite: undefined as ((path: string) => void) | undefined,
  afterRemove: undefined as ((path: string) => void) | undefined,
}));

vi.mock('node:fs', async (importOriginal) => {
  const fs = await importOriginal<typeof import('node:fs')>();
  return {
    ...fs,
    writeFileSync: (...args: Parameters<typeof fs.writeFileSync>) => {
      between.beforeWrite?.(String(args[0]));
      fs.writeFileSync(...args);
    },
    rmSync: (...args: Parameters<typeof fs.rmSync>) => {
      fs.rmSync(...args);
      between.afterRemove?.(String(args[0]));
    },
  };
});

// A read-only parent is how a directory is refused here, and permission bits
// bind neither the superuser nor Windows: there, nothing refuses.
const refuses = process.platform !== 'win32' && process.getuid?.() !== 0;

let project: string;

beforeEach(async () => {
  project = await mkdtemp(resolve(tmpdir(), 'variance-authority-seam-'));
});

afterEach(async () => {
  await chmod(resolve(project, 'locked'), 0o755).catch(() => undefined);
  await rm(project, { recursive: true, force: true });
});

describe('the cycle a worker reads before taping a story', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('reads the new cycle when a settled run reopens the same journal directory', () => {
    vi.stubEnv('VARIANCE_AUTHORITY_STORY', 'watch');
    const run = newRun(resolve(project, 'cache', 'coverage.bin'), project, 'presence');
    const first = run.storyRun;
    expect(first).toEqual(expect.any(String));
    expect(storyRuns.storyRunOf(run.runDirectory)).toBeUndefined();

    run.settled = true;
    reopenRun(run, run.startedAt + 1);

    const rerun = storyRuns.storyRunOf(run.runDirectory);
    expect(rerun).toEqual(expect.any(String));
    expect(rerun).toBe(run.storyRun);
    expect(rerun).not.toBe(first);
    expect(storyRuns.takeStoryRun(run.runDirectory)).toBe(rerun);
  });

  it('clears only the run stamp it published when the process exits without folding', () => {
    const runDirectory = resolve(project, '.run-open');
    const unrelated = resolve(project, '.run-other-story-run');
    writeFileSync(unrelated, 'other-cycle');
    const before = new Set(process.listeners('exit'));

    storyRuns.writeStoryRun(runDirectory, 'open-cycle');
    try {
      const registered = process.listeners('exit').filter((listener) => !before.has(listener));
      expect(registered).toHaveLength(1);
      expect(storyRuns.storyRunOf(runDirectory)).toBe('open-cycle');
      registered[0]!(0);
      expect(storyRuns.storyRunOf(runDirectory)).toBeUndefined();
      expect(existsSync(unrelated)).toBe(true);
    } finally {
      storyRuns.takeStoryRun(runDirectory);
    }
  });

  it('carries the suite kind’s node-text switch to its workers beside the cycle', () => {
    vi.stubEnv('VARIANCE_AUTHORITY_STORY', 'watch');
    execFileSync('git', ['init', '-q'], { cwd: project });
    writeFileSync(resolve(project, 'variance.config.json'), JSON.stringify({ suites: { fast: { kind: 'unit' } }, kind: { unit: { story: { 'node-count': false } } } }));
    const run = newRun(resolve(project, 'cache', 'coverage.bin'), project, 'presence', 'fast');
    run.settled = true;
    reopenRun(run, run.startedAt + 1);

    expect([storyRuns.storyRunOf(run.runDirectory), storyRuns.nodeTextOf(run.runDirectory)]).toEqual([run.storyRun, false]);
    expect(storyRuns.takeStoryRun(run.runDirectory)).toBe(run.storyRun);
  });

  it('leaves the page watch its default where the kind switches nothing', () => {
    storyRuns.writeStoryRun(resolve(project, '.run-plain'), 'plain-cycle');
    try {
      expect(storyRuns.nodeTextOf(resolve(project, '.run-plain'))).toBeUndefined();
    } finally {
      storyRuns.takeStoryRun(resolve(project, '.run-plain'));
    }
  });

  it('has no cycle without a worker journal directory', () => {
    expect(storyRuns.storyRunOf(undefined)).toBeUndefined();
  });

  it('reports an unreadable cycle file instead of reusing the first cycle', async () => {
    const runDirectory = resolve(project, '.run-first');
    await mkdir(storyRuns.storyRunFile(runDirectory));

    expect(() => storyRuns.storyRunOf(runDirectory)).toThrow(expect.objectContaining({ code: 'EISDIR' }));
  });
});

it.runIf(refuses)('goes on past a directory it made that the platform will not let go of, and takes it off on a later call', async () => {
  const run = { made: new Set<string>() };
  const shim = writeSeamModule(run, resolve(project, 'locked', '.variance-authority', 'setup.mjs'), '');
  await chmod(resolve(project, 'locked'), 0o555);

  expect(() => removeSeamModules(run, [shim])).not.toThrow();
  expect(existsSync(shim)).toBe(false);
  expect(existsSync(dirname(shim))).toBe(true);

  await chmod(resolve(project, 'locked'), 0o755);
  removeSeamModules(run, []);
  expect(existsSync(resolve(project, 'locked'))).toBe(false);
  expect(existsSync(project)).toBe(true);
  expect(run.made).toEqual(new Set());
});

/** A real repository with one commit; `.gitignore` files are the only ignore rules it reads. */
function repository(): void {
  vi.stubEnv('GIT_CONFIG_GLOBAL', '/dev/null');
  vi.stubEnv('GIT_CONFIG_NOSYSTEM', '1');
  vi.stubEnv('XDG_CONFIG_HOME', project);
  const git = (...args: string[]): void => {
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], { cwd: project, stdio: 'ignore' });
  };
  git('init', '--quiet');
  git('commit', '--quiet', '--allow-empty', '-m', 'first');
}

describe('a module the seam writes into the checkout', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    between.beforeWrite = undefined;
    between.afterRemove = undefined;
  });

  const shimIn = (directory: string): string => resolve(directory, '.variance-authority', 'test-selection-setup-1-a.mjs');

  it.each([
    ['at the top of the checkout', ''],
    ['in a package below it', 'packages/app/'],
  ])('is not a change to the checkout it lands in, %s', async (_, prefix) => {
    repository();
    const root = resolve(project, prefix);
    await mkdir(root, { recursive: true });
    await writeFile(resolve(root, 'edited.ts'), '');

    writeSeamModule({ made: new Set<string>() }, shimIn(root), '');

    expect(await workingTreeChanges(root, prefix)).toEqual({ changed: ['edited.ts'], gone: [] });
  });

  it('leaves a file the project keeps beside it a change, as it was before the run', async () => {
    repository();
    await mkdir(resolve(project, '.variance-authority'));
    await writeFile(resolve(project, '.variance-authority', 'journeys.bin'), '');

    writeSeamModule({ made: new Set<string>() }, shimIn(project), '');

    expect(await workingTreeChanges(project, '')).toEqual({ changed: ['.variance-authority/journeys.bin'], gone: [] });
  });

  it('takes its ignore file off with the directory the run made for it', () => {
    const run = { made: new Set<string>() };
    const shim = writeSeamModule(run, shimIn(project), '');

    removeSeamModules(run, [shim]);

    expect(existsSync(dirname(shim))).toBe(false);
  });

  it('leaves a directory the project already had as it found it', async () => {
    await mkdir(resolve(project, '.variance-authority'));
    await writeFile(resolve(project, '.variance-authority', 'journeys.bin'), '');
    const run = { made: new Set<string>() };
    const shim = writeSeamModule(run, shimIn(project), '');

    removeSeamModules(run, [shim]);

    expect(await readdir(resolve(project, '.variance-authority'))).toEqual(['journeys.bin']);
  });

  it('keeps its ignore file while a module of another run is still beside it', () => {
    const run = { made: new Set<string>() };
    const shim = writeSeamModule(run, shimIn(project), '');
    writeSeamModule({ made: new Set<string>() }, resolve(project, '.variance-authority', 'test-selection-setup-2-b.mjs'), '');

    removeSeamModules(run, [shim]);

    expect(existsSync(resolve(project, '.variance-authority', '.gitignore'))).toBe(true);
  });

  it('keeps an ignore file the project wrote there itself', async () => {
    const ignore = resolve(project, '.variance-authority', '.gitignore');
    await mkdir(dirname(ignore));
    await writeFile(ignore, 'test-selection-*\n');
    const run = { made: new Set<string>() };
    const shim = writeSeamModule(run, shimIn(project), '');

    removeSeamModules(run, [shim]);

    expect(await readFile(ignore, 'utf8')).toBe('test-selection-*\n');
  });

  it('keeps its ignore file when the end of another run takes it off while the module is written', () => {
    const ignore = resolve(project, '.variance-authority', '.gitignore');
    between.beforeWrite = (path) => {
      if (path === shimIn(project)) rmSync(ignore);
    };

    writeSeamModule({ made: new Set<string>() }, shimIn(project), '');

    expect(existsSync(ignore)).toBe(true);
  });

  it('puts its ignore file back when a module of another run lands while it is taken off', () => {
    const ignore = resolve(project, '.variance-authority', '.gitignore');
    const run = { made: new Set<string>() };
    const shim = writeSeamModule(run, shimIn(project), '');
    between.afterRemove = (path) => {
      if (path === ignore) writeFileSync(resolve(project, '.variance-authority', 'test-selection-setup-2-b.mjs'), '');
    };

    removeSeamModules(run, [shim]);

    expect(existsSync(ignore)).toBe(true);
  });
});
