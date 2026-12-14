/**
 * `docs_retried_tests` — which recorded test cases ended differently from one
 * attempt to the next, with every attempt of each, and which passed in one run
 * and threw in another over the same code.
 *
 * Nothing here runs a test or retries one: `recordedAttempts` owns what the
 * runner said of each attempt. A runner reports a retried case as its last
 * attempt, so a case that failed and then passed reads as passed everywhere
 * else; here it is listed with both.
 */

// compass: variance-authority.report.agent-surface

import type { Tool } from '@variance-authority/mcp/tools';
import { recordedAttempts, type RanBothWays, type RecordedAttempts, type RetriedCase } from '@variance-authority/sense';
import { limitOf, shellWord, spellingOf } from '@variance-authority/mcp/tools';
import { RECORDING } from './format.js';
import { eachSuite, spent } from './slowest-format.js';

/** Cases listed per suite when the question names no limit. */
export const RETRIED = 10;

/** How much of a failure's first line an attempt row prints. */
const MESSAGE_WIDTH = 120;

const NAMED = 'Ended differently across attempts';

const RUNS = 'Ended differently across runs over the same code';

/** An attempt the record has no row of: the process running it died before the runner said how it ended. */
const UNSAID = 'ended unreported';

/** The answer, from what each suite's recording said, read at `now`. */
export function formatRetried(suites: readonly RecordedAttempts[], now: number): string {
  return eachSuite(suites, now, NAMED, told);
}

function told(suite: RecordedAttempts, named: string): string[] {
  const runs = 'unread' in suite ? [] : ranLines(suite, named.replace(NAMED, RUNS), ('differed' in suite ? suite.differed?.length ?? 0 : 0) > 0);
  return runs.length === 0 ? attemptLines(suite, named) : [...attemptLines(suite, named), '', ...runs];
}

/**
 * The cases whose kept runs over the same code passed and threw; nothing where
 * the record kept no such runs. The cases shown by their attempts are left out
 * of these, so where there are any, `none` says none beyond them.
 */
function ranLines({ ranBothWays, ranBothWaysTotal }: { readonly ranBothWays?: readonly RanBothWays[]; readonly ranBothWaysTotal?: number }, named: string, beyond: boolean): string[] {
  if (ranBothWays === undefined) return [];
  if (ranBothWays.length === 0) {
    return [beyond
      ? `${named}: none beyond the cases above; no other case the record kept runs of passed in one and threw in another.`
      : `${named}: none; no case the record kept runs of passed in one and threw in another.`];
  }
  return [
    `${named}:`,
    ...ranBothWays.flatMap(({ file, name, passed, threw }) => [
      `  ${file}  ${name}  passed ${counted(passed, 'run')}, threw ${counted(threw, 'run')}`,
      `    compare them: variance story --compare outcome --file ${shellWord(file)} --name ${shellWord(name)}`,
    ]),
    `${ranBothWays.length} of ${ranBothWaysTotal ?? ranBothWays.length} case(s) shown.`,
  ];
}

function counted(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}

function attemptLines(suite: RecordedAttempts, named: string): string[] {
  if ('unread' in suite) return [`${named}: none read from ${suite.recording}, ${suite.unread}.`];
  if ('unkept' in suite) {
    return [
      `${named}: attempts were not kept in ${suite.recording}, so it does not say whether a case was retried. ` +
        'A run keeps them when its runner reports each attempt, every shard of it kept them, and so did the record it carries cases from.',
    ];
  }
  if (suite.retried === 0) return [`${named}: none; no case of the ${suite.cases} recorded ran more than once.`];
  if (suite.differing === 0) return [`${named}: none; the ${suite.retried} retried case(s) ended the same way every attempt.`];
  const same = suite.retried - suite.differing;
  return [
    `${named}:`,
    ...suite.differed.flatMap(caseLines),
    `${suite.differed.length} of ${suite.differing} case(s) shown` +
      `${same === 0 ? '.' : `; ${same} other retried case(s) ended the same way every attempt.`}`,
  ];
}

/** One case and, under it, each attempt: how it ended, how long it ran, and where and with what it failed. */
function caseLines({ file, name, limit, attempts }: RetriedCase): string[] {
  return [
    `  ${file}  ${name}${limit === undefined ? '' : `  (limit ${spent(limit)})`}`,
    ...Array.from({ length: attempts.at(-1)?.attempt ?? 0 }, (_, at) => {
      const { ended, duration, frame, message } = attempts.find(({ attempt }) => attempt === at + 1) ?? { ended: UNSAID };
      return [`    attempt ${at + 1}`, ended, duration === undefined ? undefined : spent(duration), frame, firstLine(message)]
        .filter((part) => part !== undefined)
        .join('  ');
    }),
  ];
}

function firstLine(message: string | undefined): string | undefined {
  const line = message?.split('\n', 1)[0]?.trim();
  if (line === undefined || line === '') return undefined;
  return line.length > MESSAGE_WIDTH ? `${line.slice(0, MESSAGE_WIDTH - 1).trimEnd()}…` : line;
}

/** Typed over nothing, like `docs_slowest_tests`: the checkout is the one the host names on the call. */
export const retriedTests: Tool<unknown> = {
  name: 'docs_retried_tests',
  description:
    'Test cases that ended both ways: attempts of the latest run (failed, then passed on retry) with how ' +
    'each ended, its duration, frame and first error line; then cases the record kept passing and throwing ' +
    `runs of over unchanged code. Not a failure rate. ${RECORDING}; runs nothing.`,
  inputSchema: {
    type: 'object',
    properties: {
      limit: {
        type: 'integer',
        minimum: 1,
        description: `Cases per list per suite; ${RETRIED} when not said.`,
      },
    },
    additionalProperties: false,
  },

  run: (_subject, input, invocation) => {
    const limit = limitOf(input, RETRIED, spellingOf(invocation));
    const root = invocation?.root;
    if (root === undefined) {
      throw new Error('`retried-tests` reads what a checkout published, and this host named no checkout to read');
    }
    return formatRetried(recordedAttempts(root, limit), Date.now());
  },
};
