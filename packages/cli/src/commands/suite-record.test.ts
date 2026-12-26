import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { writeTestCoverage } from '@variance-authority/sense/coverage';
import { describe, expect, test, vi } from 'vitest';
import { oneRecord } from '../args.js';
import { OperatorError } from '../exit.js';
import { parseArgs } from '../parse.js';
import { selectOutput } from './select-command.js';
import { landingRecord, refiningRecord, selectingRecord, suiteRecord } from './suite-record.js';

// The fixtures have no mainline, which a CI run refuses to do without.
vi.mock('ci-info', () => ({ isCI: false }));

async function repository(config?: unknown): Promise<string> {
  const at = await mkdtemp(resolve(tmpdir(), 'va-suite-record-'));
  execFileSync('git', ['init', '--quiet', at]);
  if (config !== undefined) await writeFile(resolve(at, 'variance.config.json'), JSON.stringify(config));

  return at;
}

const TWO = { suites: { unit: { kind: 'unit' }, stories: { kind: 'visual' } } };

describe('the record a one-runner command reads', () => {
  test('is the repository one record when no suite is declared', async () => {
    const at = await suiteRecord(await repository({ project: 'p' }));

    expect(at.endsWith('/coverage.bin')).toBe(true);
    expect(at).not.toContain('/suites/');
  });

  test('is refused as unreachable when its path cannot be asked, never read as no record', async () => {
    const root = await repository({ suites: { stories: { kind: 'visual' } } });
    const own = testCoverageFile(root, { suite: 'stories' });
    await mkdir(dirname(own), { recursive: true });
    await symlink(own, own);

    await expect(suiteRecord(root)).rejects.toThrow(/could not be reached/u);
  });

  test('is the only declared suite when none is named', async () => {
    const root = await repository({ suites: { stories: { kind: 'visual' } } });

    expect((await suiteRecord(root)).endsWith('/suites/stories/coverage.bin')).toBe(true);
  });

  test('is the named suite when more than one is declared', async () => {
    const root = await repository(TWO);

    expect((await suiteRecord(root, 'unit')).endsWith('/suites/unit/coverage.bin')).toBe(true);
  });

  test('is refused with the suites listed when more than one is declared and none is named', async () => {
    const refused = suiteRecord(await repository(TWO));

    await expect(refused).rejects.toBeInstanceOf(OperatorError);
    await expect(refused).rejects.toThrow(
      'the root variance.config.json declares the suites "stories", "unit", and each records on its own; ' +
        'pass `--suite <name>` to say which record to read',
    );
  });

  test('is refused by name for a suite the root config does not declare', async () => {
    const refused = suiteRecord(await repository(TWO), 'e2e');

    await expect(refused).rejects.toBeInstanceOf(OperatorError);
    await expect(refused).rejects.toThrow('the suite "e2e" is not declared in');
  });
});

describe('the record `run --since` selects from', () => {
  const SPLIT = { suites: { unit: { kind: 'unit' }, e2e: { kind: 'e2e', relations: false } } };

  test('carries nothing more than the record for a suite that allows relations', async () => {
    const selecting = await selectingRecord(await repository(SPLIT), 'unit');

    expect(selecting.file.endsWith('/suites/unit/coverage.bin')).toBe(true);
    expect(selecting).not.toHaveProperty('unmeasured');
  });

  test('says a suite declaring relations false sends a file its record did not measure to nothing', async () => {
    const selecting = await selectingRecord(await repository(SPLIT), 'e2e');

    expect(selecting.file.endsWith('/suites/e2e/coverage.bin')).toBe(true);
    expect(selecting.unmeasured).toBe('nothing');
  });

  test('carries the precision a suite declares', async () => {
    const root = await repository({ suites: { unit: { kind: 'unit', precision: 'file-use' }, e2e: { kind: 'e2e' } } });

    expect((await selectingRecord(root, 'unit')).precision).toBe('file-use');
    expect(await selectingRecord(root, 'e2e')).not.toHaveProperty('precision');
  });
});

describe('the record a read the command runs without asks for', () => {
  test('is none when more than one suite is declared and none is named', async () => {
    expect(await refiningRecord(await repository(TWO))).toBeUndefined();
  });

  test('is the named suite when more than one is declared', async () => {
    const at = await refiningRecord(await repository(TWO), 'unit');

    expect(at?.endsWith('/suites/unit/coverage.bin')).toBe(true);
  });

  test('is the only declared suite when none is named', async () => {
    const at = await refiningRecord(await repository({ suites: { stories: { kind: 'visual' } } }));

    expect(at?.endsWith('/suites/stories/coverage.bin')).toBe(true);
  });

  test('is still refused by name for a suite the root config does not declare', async () => {
    await expect(refiningRecord(await repository(TWO), 'e2e')).rejects.toThrow('the suite "e2e" is not declared in');
  });
});

describe('the record a one-runner command reads in a worktree that has not run', () => {
  // A relative `cacheRoot` in both checkouts keeps each layer inside its own
  // checkout, whatever cache the suite running this was pointed at.
  async function layered(config: object = {}): Promise<{ primary: string; path: string }> {
    const at = await mkdtemp(resolve(tmpdir(), 'va-suite-record-layers-'));
    const primary = resolve(at, 'primary');
    const gitdir = resolve(primary, '.git', 'worktrees', 'feature');
    await mkdir(gitdir, { recursive: true });
    const path = resolve(at, 'feature');
    await mkdir(path, { recursive: true });
    await writeFile(resolve(path, '.git'), `gitdir: ${gitdir}\n`);
    for (const where of [primary, path]) {
      await writeFile(resolve(where, 'variance.config.json'), JSON.stringify({ cacheRoot: '.cache', ...config }));
    }

    return { primary, path };
  }

  test('is the primary checkout\'s, and a landing still goes to the worktree\'s own layer', async () => {
    const { primary, path } = await layered({ suites: { unit: { kind: 'unit' } } });
    const base = testCoverageFile(primary, { suite: 'unit' });
    await writeTestCoverage(base, { version: 3, instrumentation: 'probe-recipe', tests: [], modules: [] });

    expect(await suiteRecord(path)).toBe(base);
    expect((await landingRecord(path)).file).toBe(testCoverageFile(path, { suite: 'unit' }));
    expect((await landingRecord(path)).file).not.toBe(base);
  });

  test('is what `variance select` reads, rather than reporting nothing recorded', async () => {
    const { primary, path } = await layered();
    const base = testCoverageFile(primary);
    await mkdir(dirname(base), { recursive: true });
    await writeFile(base, 'this is not a snapshot');

    // Unreadable on purpose: only a reader that opened the primary checkout's
    // file can refuse it, and one that looked only in the worktree's own layer
    // skips nothing instead.
    await expect(selectOutput({ cwd: path, format: 'plain', noGit: true })).rejects.toThrow(/could not be read/);
  });
});

describe('`--suite` beside a path', () => {
  test('is refused, because both name the record', () => {
    expect(() => oneRecord('unit', '/x/coverage.bin', '--execution')).toThrow(
      '`--suite` and `--execution` both name the record; pass one',
    );
    expect(() => oneRecord('unit', undefined, '--into')).not.toThrow();
    expect(() => parseArgs(['journeys', 'shard.bin', '--into', 'x', '--suite', 'unit'])).toThrow(
      '`--suite` and `--into` both name the record',
    );
    expect(parseArgs(['run', '--since', 'main', '--suite', 'stories'])).toMatchObject({ suite: 'stories' });
  });
});

describe('`variance select --suite` beside `--execution`', () => {
  // A journey file is not a record, and `--suite` beside one says whose
  // `before` it is read against; a snapshot named by path is the record.
  test('is parsed, since only the file it names says whether it is a record', () => {
    expect(parseArgs(['select', '--suite', 'unit', '--execution', 'x'])).toMatchObject({ suite: 'unit' });
  });

  test('is refused for a snapshot named by path, because both name the record', async () => {
    const at = await repository(TWO);
    const file = resolve(at, 'coverage.va');
    await writeTestCoverage(file, { version: 3, instrumentation: 'fixture', commit: 'c0ffee', tests: [], modules: [] });

    await expect(selectOutput({ cwd: at, format: 'plain', noGit: true, execution: file, suite: 'unit' })).rejects.toThrow(
      '`--suite` and `--execution` both name the record; pass one',
    );
  });
});

describe('`variance select --suite`', () => {
  test('reads the named suite record, and says where it looked', async () => {
    const root = await repository(TWO);
    execFileSync('git', ['-c', 'user.name=v', '-c', 'user.email=v@v', 'commit', '--quiet', '--allow-empty', '-m', 'c'], { cwd: root });
    const said = await selectOutput({ cwd: root, format: 'plain', suite: 'stories', noGit: true });

    expect(said.err).toContain('/suites/stories/coverage.bin');
  });
});
