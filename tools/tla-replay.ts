import { deepStrictEqual } from 'node:assert/strict';
import { expect, it } from 'vitest';

/** One case a TLA+ model exported: what it asks, and what the model answers. */
interface ExportedCase {
  readonly question: object;
  readonly answers: object;
}

/**
 * What the code did, in the shape of the model's answers. Where the model answers with a TLA+
 * set, whose exported order means nothing, observe a `Set`, made with `distinct`.
 */
export type Observed<Answer> =
  Answer extends readonly (infer Member)[]
    // A list that is empty in one case says nothing about its members.
    ? [Member] extends [never] ? readonly unknown[] | ReadonlySet<unknown> : readonly Observed<Member>[] | ReadonlySet<Member>
    : Answer extends object ? { readonly [Name in keyof Answer]: Observed<Answer[Name]> }
      : Answer;

/** The model's answer as the observation spells it: a list is a set where a set was observed. */
function spelled(answer: unknown, observed: unknown): unknown {
  if (Array.isArray(answer)) {
    if (observed instanceof Set) return distinct(answer);
    return answer.map((member, at) => spelled(member, Array.isArray(observed) ? observed[at] : undefined));
  }
  if (typeof answer !== 'object' || answer === null) return answer;
  const named = (observed ?? {}) as Readonly<Record<string, unknown>>;
  return Object.fromEntries(Object.entries(answer).map(([name, value]) => [name, spelled(value, named[name])]));
}

/** The members the code named, as a set to observe: one named twice fails instead of vanishing. */
export function distinct<Member>(members: Iterable<Member>): ReadonlySet<Member> {
  const listed = [...members];
  const set = new Set(listed);
  expect(listed).toHaveLength(set.size);
  return set;
}

/**
 * Fails unless every answer was observed, and nothing else was. Vitest's own comparison would
 * let a matcher in the observation answer for the code.
 */
export function compared(observed: unknown, answers: object): void {
  deepStrictEqual(observed, spelled(answers, observed));
}

/**
 * Replays every case a TLA+ model exported, one test each, in a `*.tla.test.ts` file.
 *
 * `observe` is given only the question. It runs the code and returns what the code did, and the
 * comparison with the model's answers is made here, so a replay cannot leave a case or an answer
 * out. Nothing stops it from reading the answers in the case file it imports: that is for review.
 *
 * `title` reads the question's fields as `it.each` does: `$scenario`.
 */
export function replays<Case extends ExportedCase>(
  title: string,
  cases: readonly Case[],
  observe: (question: Case['question']) => Promise<Observed<Case['answers']>> | Observed<Case['answers']>,
  timeout?: number,
): void {
  it.each(cases.map(({ question, answers }) => [question, answers] as const))(title, async (question, answers) => {
    compared(await observe(question), answers);
  }, timeout);
}

/**
 * Replays every case in one test, for cases that are moments of one costly history: `observe`
 * is given all the questions and returns what the code did for each, in the questions' order.
 */
export function replaysTogether<Case extends ExportedCase>(
  title: string,
  cases: readonly Case[],
  observe: (questions: readonly Case['question'][]) => Promise<readonly Observed<Case['answers']>[]> | readonly Observed<Case['answers']>[],
  timeout?: number,
): void {
  const questions = cases.map(({ question }) => question);
  it(title, async () => {
    const observed = await observe(questions);
    expect(observed).toHaveLength(cases.length);
    compared(observed.map((answers, at) => ({ question: questions[at], answers })), [...cases]);
  }, timeout);
}
