// compass: variance-authority.reach

/**
 * The answer for a file a record holds no line of: the test files that loaded
 * it, or a refusal when none did.
 *
 * A module the run loaded without instrumenting it has a row with no blocks,
 * and every test file that loaded it holds it as a precondition. That is what
 * `variance select` reads for it, so a change to it selects every one of those
 * files whole, and `covering` names the same files from the same table
 * (`held-as-precondition.ts`). No case and no line is named: nothing measured
 * them. A record whose coverage does not read cannot say whether any test file
 * loaded it, and is refused as that, not as a file the run never loaded.
 *
 * It names the asked path and nothing else. Two paths are two files: a
 * recorded path that shares the asked one's name, or ends in it, is another
 * file, and offering it sends the reader to ask about code they did not mean.
 */

import type { TestFileEntered } from '@variance-authority/sense/journeys';
import type { SuiteKind } from '@variance-authority/sense/suites';
import { OperatorError } from '../exit.js';

/** Refuse `file`, which the record at `from`, holding `count` files when that is known, does not hold. */
export function unloadedFile(file: string, from: string, count?: number): OperatorError {
  const holds = count === undefined ? '' : `, which holds ${count} file${count === 1 ? '' : 's'}, each named from the repository root`;
  return new OperatorError(
    `\`${file}\` is not in the index at \`${from}\`${holds}. A file the run never loaded has no answer here, and that is a different statement from no test covering it.`,
    { kind: 'unloaded' },
  );
}

/** What a test file's cases entered, as `covering` carries it: the scanner's answer, the absent reason aside. */
export type Entered = Omit<TestFileEntered, 'notRecorded'>;

/** A refusal of a test file that says what its cases entered, when the record could tell. */
export class TestFileRefusal extends OperatorError {
  readonly entered?: Entered;

  constructor(message: string, entered: Entered | undefined) {
    super(message, { kind: 'test' });
    if (entered !== undefined) this.entered = entered;
  }
}

/**
 * Refuse `file`, a test file the record holds `cases` of: a test file is
 * recorded as the owner of its cases, not as measured code, so it has no line
 * to answer for, and the run did load it. What its cases `entered` is said
 * instead, as facts: which level a file tests at is the reader's to judge from
 * them, never inferred here. The question that starts from a test is another
 * one, and the refusal names it.
 */
export function testFile(file: string, cases: number, answer?: TestFileEntered): TestFileRefusal {
  const unread = answer?.notRecorded ?? undefined;
  const entered = answer === undefined || unread !== undefined ? undefined : withoutReason(answer);
  const said = unread !== undefined ? `What its cases entered is not read: ${unread}. ` : entered === undefined ? '' : `${enteredText(entered)} `;
  return new TestFileRefusal(
    `\`${file}\` is a test file: the record holds its ${cases} case${cases === 1 ? '' : 's'}, not its lines, so no region of it can be said. ` +
      said +
      `To ask what its tests ran: \`variance ask test-composition --file ${file}\`.`,
    entered,
  );
}

const withoutReason = ({ notRecorded: _, ...entered }: TestFileEntered): Entered => entered;

const counted = (count: number, noun: string): string => `${count} ${noun}${count === 1 ? '' : 's'}`;

/** What a test file's cases entered, in sentences, and what the record cannot say of them. */
function enteredText(entered: Entered): string {
  const { cases, idle, modules, packages, more, unpackaged, oneModule, crossing } = entered;
  const unsaid = 'Whether a case opened a page or started another process is not read here.';
  if (idle === cases) return `Its cases entered no function. ${unsaid}`;
  const owned = packages.length + more;
  const named = owned === 0 ? 'in no package' : `in ${counted(owned, 'package')}: ${packages.join(', ')}${more === 0 ? '' : `, and ${more} more`}`;
  const outside = owned === 0 || unpackaged === 0 ? '' : `, and ${counted(unpackaged, 'module')} in none`;
  const of = idle === 0 ? '' : `, and ${idle} entered no function`;
  return `Its cases entered ${counted(modules, 'module')}, ${named}${outside}. ` +
    `Of their ${counted(cases, 'recorded run')}, ${oneModule} entered one module, ${crossing} entered more than one package${of}. ${unsaid}`;
}

/**
 * Where a test file's facts disagree with the kind its suite declares, the
 * fact: a case of a `unit` suite that entered modules of more than one
 * package. The declared kind stays the answer; the fact is named beside it.
 */
export function disagreement(kind: SuiteKind, entered: Entered | undefined): string | undefined {
  if (kind !== 'unit' || entered === undefined || entered.crossing === 0) return undefined;
  return `${entered.crossing} of the ${counted(entered.cases, 'recorded run')} of its cases entered more than one package`;
}

/**
 * Refuse `file`, which the record at `from` does not hold because the commit
 * it was made at, `commit`, did not hold the file. That is a record older than
 * the file, not a run that never loaded it, so it is `older`, not `unloaded`.
 * The sentence names no run: `covering` ends the refusal with its Record gap,
 * which names the run and counts what it costs (`evidence-gap.ts`), so a
 * reader for whom the run is out of reach sees that before starting it.
 */
export function addedSince(file: string, from: string, commit: string): RecordOlder {
  return new RecordOlder(
    `\`${file}\` did not exist at ${commit.slice(0, 12)}, the commit the record at \`${from}\` was made at, ` +
      'so that record has no answer for it.',
    commit,
    from,
  );
}

/** The `older` refusal, with the commit its record was made at: the base the diff of files added since is taken from. */
export class RecordOlder extends OperatorError {
  readonly commit: string;
  /** The record that predates the file, which the gap asks selection about. */
  readonly from: string;

  constructor(message: string, commit: string, from: string) {
    super(message, { kind: 'older' });
    this.commit = commit;
    this.from = from;
  }
}

/**
 * Refuse `file`, which the record at `from` does not hold, when git cannot list
 * `commit`, the commit that record was made at — a shallow clone, or a commit
 * never fetched — and said `said`. Whether the file existed then is not known,
 * so neither `unloaded` nor `older` is claimed.
 */
export function unreadCommit(file: string, from: string, commit: string, said: string): OperatorError {
  return new OperatorError(
    `\`${file}\` is not in the record at \`${from}\`, and git could not read ${commit.slice(0, 12)}, the commit that ` +
      `record was made at (${said}), so whether the file existed when the suite ran is not known.`,
  );
}

/**
 * Refuse `file`, which the index at `from` does not hold, when `from` is a
 * coverage record whose coverage cannot be read: it kept cases and no coverage,
 * or its coverage does not decode. Its preconditions are where a module the
 * run loaded without instrumenting it is kept, so the record cannot say whether
 * a test file loaded this one, and the refusal does not say the run never did:
 * it carries no `unloaded` kind for a caller to act on.
 */
export function unreadPreconditions(file: string, from: string): OperatorError {
  return new OperatorError(
    `\`${file}\` is not in the index at \`${from}\`, and that record's coverage cannot be read, so whether ` +
      'a test file loaded it without instrumenting it is not known.',
  );
}

/**
 * The test files that hold `file` as a precondition (`heldAsPrecondition`),
 * said for a person, one to a line, and why no line of it has a case: the run
 * loaded it uninstrumented, or no row of the record holds it, because the suite
 * declares it or a test file imported it as text, and the record does not say
 * which. One every test file holds is said as that, not as a list of the suite.
 */
export function preconditionText(
  file: string,
  tests: readonly string[],
  held: 'loaded' | 'unrecorded' = 'loaded',
  among = tests.length,
): string {
  if (held === 'unrecorded') {
    const because = 'because the suite declares it or a module the test file loaded imported it as text';
    const why = 'so no case is recorded entering any line of it';
    if (tests.length === 0) return `No test file of these cases holds ${file} as a precondition: it is not instrumented, and other test files hold it as one, ${because}, ${why}.`;
    if (tests.length === among) {
      return `${file} is not instrumented: it is a precondition of ${
        among === 1 ? 'the one test file' : `every one of the ${among} test files`
      } these cases come from, ${because}, ${why}, and a change to it selects all of them.`;
    }
    return [
      `${file} is not instrumented: it is a precondition of ${tests.length} of the ${among} test files ` +
        `these cases come from, ${because}, ${why}, and a change to it selects every one.`,
      ...tests.map((test) => `  ${test}`),
    ].join('\n');
  }
  if (tests.length === 0) {
    return `No test file of these cases holds ${file} as a precondition: the run loaded it without instrumenting it, ` +
      'so no line of it has a recorded case.';
  }
  return [
    `${file} is a precondition of ${tests.length} test file${tests.length === 1 ? '' : 's'}, and a change to it ` +
      'selects every one: the run loaded it without instrumenting it, so no line of it has a recorded case.',
    ...tests.map((test) => `  ${test}`),
  ].join('\n');
}
