// compass: variance-authority.reach
/**
 * Run a pytest suite and land which Python functions each test ran.
 *
 * CPython counts the lines (`sys.monitoring`, 3.12 and later), so nothing is
 * placed: `python/variance_pytest.py` is loaded into pytest, writes the lines
 * each test ran, and the addon's `pythonCoverage` charges them to the Python
 * reader's functions. The journals land through the fold, which cuts each `.py`
 * file again from the checkout as it cuts a module.
 */

import { spawn } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { append } from '@variance-authority/core/append';
import { native } from '../addon.js';
import { openRun, writeJournals } from './case-journals.js';
import { finishedCase } from './case-durations.js';
import { whyAbsent } from './native-modules.js';
import { repositoryRoot } from './repository-root.js';

export interface PythonRun {
  /** Where pytest runs. */
  readonly cwd: string;
  readonly suite?: string | undefined;
  /** The record to write, in place of the suite's. */
  readonly coverageFile?: string | undefined;
  /** What follows `pytest`: the paths, markers and options to run. */
  readonly args?: readonly string[];
}

/** What the plugin writes for one test. */
interface Written {
  readonly nodeid: string;
  readonly file: string;
  readonly passed: boolean;
  /** Whether pytest left another test of the same file out: `-k`, `-m`, a node id, or a plugin that drops tests. */
  readonly narrowed: boolean;
  readonly duration: number;
  readonly lines: Readonly<Record<string, readonly number[]>>;
}

/**
 * Run `run`'s pytest suite with the recorder loaded, and fold what each test
 * ran into the suite's record. Answers how many tests failed, or pytest's own exit when it exited non-zero with none failed.
 */
export async function recordPython(run: PythonRun): Promise<number> {
  const pythonCoverage = native()?.pythonCoverage;
  if (pythonCoverage === undefined) throw new Error(`recording a pytest suite requires the Sense native addon: ${whyAbsent('pythonCoverage')}`);
  // The plugin writes real paths, so the root is spelled the same way.
  const root = realpathSync(repositoryRoot(run.cwd));
  const { selection, fold } = openRun(root, run, 'No Python file of the checkout was entered: check that the tests run code under the repository root.');
  const written = `${selection.runDirectory}-python`;
  rmSync(written, { recursive: true, force: true });
  mkdirSync(written, { recursive: true });
  try {
    const plugin = fileURLToPath(new URL('../../python', import.meta.url));
    const code = await exit('python3', ['-m', 'pytest', '-p', 'variance_pytest', ...(run.args ?? [])], run.cwd, {
      ...process.env,
      PYTHONPATH: [plugin, process.env['PYTHONPATH']].filter((path) => path !== undefined && path !== '').join(delimiter),
      VARIANCE_PYTHON_OUT: written,
      VARIANCE_PYTHON_ROOT: root,
    });
    const tests = readdirSync(written).map((name) => JSON.parse(readFileSync(join(written, name), 'utf8')) as Written);
    // Without a single test written, pytest failed before running any: its own output says why.
    if (tests.length === 0) throw new Error(`pytest ran no test (exit ${code}); the recorder wrote nothing`);
    const files = new Map<string, Written[]>();
    for (const test of tests) append(files, test.file, test);
    const finished = [];
    for (const [testFile, ran] of files) {
      const entered = pythonCoverage(ran.map((test) => Object.entries(test.lines).map(([file, lines]) => ({ file, lines: Uint32Array.from(lines) }))), root);
      writeJournals(selection, testFile, ran.map((test) => ({ name: test.nodeid })), entered);
      finished.push({
        filepath: testFile,
        // A non-zero exit no failed test explains is pytest stopping early or a file that did not collect: a file that wrote is not known to have finished.
        // A narrowed file ran in part, so the tests pytest left out keep the rows an earlier run gave them.
        complete: code === 0 && ran.every((test) => test.passed && !test.narrowed),
        cases: ran.map((test) => finishedCase(test.nodeid, undefined, test.duration)),
      });
    }
    await fold(finished);
    const failed = tests.filter((test) => !test.passed).length;
    return failed === 0 ? code : failed;
  } finally {
    rmSync(written, { recursive: true, force: true });
  }
}

/** A process run with its output passed through: its exit code. */
function exit(program: string, args: readonly string[], cwd: string, env: NodeJS.ProcessEnv): Promise<number> {
  return new Promise((resolve, reject) => {
    const child = spawn(program, args, { cwd, stdio: 'inherit', env });
    child.on('error', reject);
    child.on('close', (code) => resolve(code ?? 1));
  });
}
