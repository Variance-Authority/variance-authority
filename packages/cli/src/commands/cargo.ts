// compass: variance-authority.reach
/** `variance cargo`: run a Cargo suite's tests one per process and record what each ran, which `recordCargo` owns. */

import { recordCargo } from '@variance-authority/sense/test-selection';
import type { ParsedCargo } from '../cargo-args.js';
import { CARGO_FAILED } from '../exit.js';

/** Record `parsed`'s suite, answering 0 when every test passed and Cargo's failure exit otherwise. */
export async function runCargo({ suite, args }: ParsedCargo, cwd = process.cwd()): Promise<number> {
  const failed = await recordCargo({ cwd, suite, args });
  return failed === 0 ? 0 : CARGO_FAILED;
}
