// compass: variance-authority.reach
/**
 * `variance proves`: the regions one recorded test entered, each broken in
 * the extreme under a command that runs the test, and which breaks it
 * survived.
 *
 * The command chooses the test and the runner; this chooses the regions,
 * from the record, and serves each break without writing the checkout. Each
 * run's verdict is what its own record says of the test, not the command's
 * exit code. A survivor says the test passed with the region broken, and never
 * why.
 */

import { EXTREME, extremeBreaks, protectionOf, repositoryRoot } from '@variance-authority/sense/test-selection';
import { EXIT_CLEAN, OperatorError, type ExitCode } from '../exit.js';
import type { ParsedProves } from '../proves-args.js';
import type { Streams } from './configless.js';
import { protectionText, provesText } from './proves-format.js';

/** How many regions one ask breaks, fewest other tests first: each costs one run of the command. */
const CAP = 20;

/** Run `parsed`'s command under each break, and print which the test survived. */
export async function runProves({ file, name, run, source }: ParsedProves, streams: Pick<Streams, 'out'>, cwd = process.cwd()): Promise<ExitCode> {
  const root = repositoryRoot(cwd);
  if (source !== undefined) {
    const protection = await protectionOf({ root, source, file, command: run, cwd, limit: CAP });
    if ('refused' in protection) throw new OperatorError(`\`proves\`: ${protection.refused}`);
    streams.out(protectionText(protection, CAP));
    return EXIT_CLEAN;
  }
  const answer = await extremeBreaks({ root, file, ...(name === undefined ? {} : { name }), command: run, cwd, limit: CAP, policy: EXTREME });
  if ('refused' in answer) throw new OperatorError(`\`proves\`: ${answer.refused}`);
  streams.out(provesText(answer, CAP));
  return EXIT_CLEAN;
}
