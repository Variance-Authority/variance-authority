// compass: variance-authority.reach
/**
 * `variance proves`: the regions the recorded tests of a test file entered,
 * each broken in the extreme under a command that runs the tests, and which
 * test noticed each break, or answered from the record where it predicts one. `--name` asks one test of the file, and `--source`
 * one source file to break.
 *
 * The command chooses the tests and the runner; this chooses the regions,
 * from the record, and serves each break without writing the checkout. Each
 * run's verdict is what its own record says of each test, not the command's
 * exit code. A survivor says the test passed with the region broken, and never
 * why.
 */

import { EXTREME, protectionOf, repositoryRoot } from '@variance-authority/sense/test-selection';
import { EXIT_CLEAN, OperatorError, type ExitCode } from '../exit.js';
import type { ParsedProves } from '../proves-args.js';
import type { Streams } from './configless.js';
import { protectionText } from './proves-format.js';

/** How many breaks one ask gives a run of their own, fewest other tests first, once the shared runs judged what they could: each costs one run of the command. */
const CAP = 20;

/** Run `parsed`'s command under each break, and print which tests noticed it. */
export async function runProves({ file, name, run, source }: ParsedProves, streams: Pick<Streams, 'out'>, cwd = process.cwd()): Promise<ExitCode> {
  const root = repositoryRoot(cwd);
  const answer = await protectionOf({ root, file, ...(name === undefined ? {} : { name }), ...(source === undefined ? {} : { source }), command: run, cwd, limit: CAP, policy: EXTREME });
  if ('refused' in answer) throw new OperatorError(`\`proves\`: ${answer.refused}`);
  streams.out(protectionText(answer, CAP));
  return EXIT_CLEAN;
}
