/// <depends path="../../../sense/python/variance_pytest.py" />
/// <depends path="../../../../docker/ci.Dockerfile" />
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import '../bin.fixture.js';
import { main } from '../bin.js';
import { runPython } from './python.js';

// `ci-info` decides CI once, when it loads, so the module is cut: these questions are asked outside CI.
vi.mock('ci-info', () => ({ isCI: false }));

const PYTHON = 'python3';

/** Whether this machine can record: CPython 3.12 or later with pytest, which the recorder needs. */
function canRecord(): boolean {
  try {
    execFileSync(PYTHON, ['-c', 'import sys, pytest; sys.exit(sys.version_info < (3, 12))'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

const FILES: Record<string, string> = {
  'pkg/__init__.py': '',
  'pkg/calc.py': 'def add(a, b):\n    return a + b\n\n\ndef mul(a, b):\n    return a * b\n',
  'tests/__init__.py': '',
  'tests/test_calc.py': 'from pkg.calc import add, mul\n\n\ndef test_add():\n    assert add(1, 2) == 3\n\n\ndef test_mul():\n    assert mul(2, 3) == 6\n',
};

/** `FILES` with a marker and a second test file: `TestSub` alone enters `pkg/sub.py`. */
const NARROWED: Record<string, string> = {
  ...FILES,
  '.gitignore': '.cache\n__pycache__\n.pytest_cache\n',
  'pytest.ini': '[pytest]\nmarkers =\n    quick: runs in no time\n',
  'pkg/other.py': 'def other():\n    return 1\n',
  'pkg/sub.py': 'def sub(a, b):\n    return a - b\n',
  'tests/test_calc.py': [
    'import pytest',
    'from pkg.calc import add, mul\nfrom pkg.sub import sub',
    '@pytest.mark.quick\ndef test_add():\n    assert add(1, 2) == 3',
    'def test_mul():\n    assert mul(2, 3) == 6',
    'class TestSub:\n    def test_sub(self):\n        assert sub(3, 2) == 1',
    '',
  ].join('\n\n'),
  'tests/test_other.py': 'from pkg.other import other\n\n\ndef test_other():\n    assert other() == 1\n',
};

const directories: string[] = [];
afterEach(() => void vi.unstubAllEnvs());
afterAll(() => {
  for (const dir of directories) rmSync(dir, { recursive: true, force: true });
});

/** A git checkout at `root` holding `files`, with its own record cache. */
function seed(root: string, files: Record<string, string>): void {
  directories.push(root);
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  execFileSync('git', ['init', '-q'], { cwd: root });
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', join(root, '.cache'));
}

/** The tests `covering` names for one function of `file` in `root`. */
async function covering(root: string, file: string, name: string): Promise<string[]> {
  let out = '';
  await main(['covering', '--root', root, '--file', file, '--function', name, '--format', 'json'], { out: (text) => (out += text), err: () => {} });
  return JSON.stringify(JSON.parse(out)).match(/tests\/test_calc\.py::\w+/g) ?? [];
}

/** Commit everything `root` holds. */
function commit(root: string): void {
  execFileSync('git', ['add', '-A'], { cwd: root });
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-qm', 'a suite'], { cwd: root });
}

/** The test files `select` leaves out of the next run, for what the checkout changed since its commit. */
async function skipped(root: string): Promise<string[]> {
  let out = '';
  const cwd = vi.spyOn(process, 'cwd').mockReturnValue(root);
  await main(['select', '--since', 'HEAD'], { out: (text) => (out += text), err: () => {} });
  cwd.mockRestore();
  return out.split('\n').filter((line) => line !== '');
}

describe.skipIf(!canRecord())('recording a pytest suite', () => {
  it('names, for each function, the tests that ran it and no other', async () => {
    const root = realpathSync(mkdtempSync(join(tmpdir(), 'variance-python-')));
    seed(root, FILES);
    const exit = await runPython({ command: 'python', args: ['-q'] }, root);

    expect(exit).toBe(0);
    expect([...new Set(await covering(root, 'pkg/calc.py', 'add'))]).toEqual(['tests/test_calc.py::test_add']);
    expect([...new Set(await covering(root, 'pkg/calc.py', 'mul'))]).toEqual(['tests/test_calc.py::test_mul']);
  });

  it.each([
    ['-k', ['-k', 'add']],
    ['-m', ['-m', 'quick']],
    ['a node id', ['tests/test_calc.py::test_add']],
    ['a node id beside a class', ['tests/test_calc.py::test_add', 'tests/test_calc.py::test_mul']],
  ])('keeps the rows of the tests a run narrowed by %s left out, and the file in the run for a change only they enter', async (_, args) => {
    const root = realpathSync(mkdtempSync(join(tmpdir(), 'variance-python-')));
    seed(root, NARROWED);
    commit(root);
    expect(await runPython({ command: 'python', args: ['-q'] }, root)).toBe(0);
    writeFileSync(join(root, 'pkg/sub.py'), NARROWED['pkg/sub.py']!.replace('return a - b', 'return a - b + 0'));
    expect(await skipped(root)).toEqual(['tests/test_other.py']);
    writeFileSync(join(root, 'pkg/sub.py'), NARROWED['pkg/sub.py']!);

    expect(await runPython({ command: 'python', args: ['-q', ...args] }, root)).toBe(0);

    const ran = [...new Set(await covering(root, 'pkg/sub.py', 'sub'))];
    writeFileSync(join(root, 'pkg/sub.py'), NARROWED['pkg/sub.py']!.replace('return a - b', 'return a - b + 0'));
    expect({ ran, skipped: await skipped(root) }).toEqual({ ran: ['tests/test_calc.py::TestSub'], skipped: ['tests/test_other.py'] });
  });

  it('takes a file as run whole when the node ids given name every test it holds', async () => {
    const root = realpathSync(mkdtempSync(join(tmpdir(), 'variance-python-')));
    seed(root, NARROWED);
    commit(root);
    const every = ['test_add', 'test_mul', 'TestSub'].map((name) => `tests/test_calc.py::${name}`);
    expect(await runPython({ command: 'python', args: ['-q', ...every] }, root)).toBe(0);

    writeFileSync(join(root, 'pkg/other.py'), NARROWED['pkg/other.py']!.replace('return 1', 'return 2 - 1'));
    expect(await skipped(root)).toEqual(['tests/test_calc.py']);
  });

  it('does not exit 0 when pytest stopped early, though every test that ran passed', async () => {
    const root = realpathSync(mkdtempSync(join(tmpdir(), 'variance-python-')));
    seed(root, { ...FILES, 'tests/test_broken.py': 'import nothing_here_exists\n' });
    const exit = await runPython({ command: 'python', args: ['-q', '--continue-on-collection-errors'] }, root);

    expect(exit).not.toBe(0);
  });
});
