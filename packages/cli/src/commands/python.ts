// compass: variance-authority.reach
/** `variance python`: run a pytest suite and record which functions each test ran, which `recordPython` owns. */

import { recordPython } from '@variance-authority/sense/test-selection';
import type { ParsedPython } from '../python-args.js';
import { PYTEST_FAILED } from '../exit.js';

/** Record `parsed`'s suite, answering 0 when every test passed and pytest's failure exit otherwise. */
export async function runPython({ suite, args }: ParsedPython, cwd = process.cwd()): Promise<number> {
  const failed = await recordPython({ cwd, suite, args });
  return failed === 0 ? 0 : PYTEST_FAILED;
}
