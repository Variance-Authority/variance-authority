import { stat } from 'node:fs/promises';
import { join } from 'node:path';
import type { ToolInvocation } from '@variance-authority/mcp/tools';
import type { Help } from '@variance-authority/package/help';
import { asOneQuestion } from '@variance-authority/sense/help-question';
import { workspaceGeneration, workspaceReadStarted } from './snapshot.js';
import { FoundNothing } from './tools/find.js';
import { grep, grepPrinted } from './tools/grep.js';
import { printedFiles, search } from './tools/search.js';
import { restsOn, symbol } from './tools/symbol.js';
import { uses, usesPrinted } from './tools/uses.js';

/** Whether a file last written at `mtimeMs` was written after a read that began at `since`, as `movedSince` in sense compares one. */
export function writtenSince(mtimeMs: number, since: number): boolean {
  return Math.floor(mtimeMs) > since;
}

/** The files an answer rests on, read as the answer read them. */
type Printed = (help: Help, input: Readonly<Record<string, unknown>>, invocation: ToolInvocation<Help>) => Iterable<string>;

/** What each answer that can say so rests on, by the question that gives it. */
const PRINTED: ReadonlyMap<string, Printed> = new Map<string, Printed>([
  [grep.name, grepPrinted],
  [symbol.name, restsOn],
  [search.name, printedFiles],
  [uses.name, usesPrinted],
]);

/**
 * Whether the files an answer rests on changed after the generation it comes
 * from began its read, so that it goes to {@link caughtUp} to be asked again:
 * a file gone, or written or moved into place after that read began. A move
 * keeps the time of the write, so the later of mtime and ctime is compared. A refresh limited to a list, made during the request that began
 * at `started`, keeps the time of the read it refreshed and is taken at its word,
 * so it is not looked at; any other generation is, the one read whole during the
 * request as well. A question its tool refuses rests on what it rested on in
 * `before`, the generation it was answered from; with none it has nothing to look at.
 */
export async function outlived(
  asked: string | undefined,
  help: Help,
  input: Readonly<Record<string, unknown>>,
  invocation: ToolInvocation<Help> & { readonly root: string },
  started: number,
  before?: Help,
): Promise<boolean> {
  const printed = asked === undefined ? undefined : PRINTED.get(asked);
  const at = workspaceGeneration(help);
  const since = workspaceReadStarted(help);
  if (printed === undefined || at === undefined || since === undefined || (Date.parse(at) >= started && since < started)) return false;
  const rested = (read: Help): readonly string[] | undefined => {
    try {
      return asOneQuestion(() => [...printed(read, input, invocation)]);
    } catch {
      return undefined;
    }
  };
  const files = rested(help) ?? (before === undefined ? undefined : rested(before));
  if (files === undefined) return false;
  // A file saved during the read may be in the generation or not, so it counts:
  // the cost of counting one that is is a read, whose later time ends the question.
  const changed = await Promise.all(files.map((file) => stat(join(invocation.root, file)).then((held) => writtenSince(Math.max(held.mtimeMs, held.ctimeMs), since), () => true)));
  return changed.includes(true);
}

/**
 * What a source question does before an answer {@link outlived} found changed
 * is believed, on `variance serve` and this package's server, which hold a
 * generation across requests. A refusal, and a name not found, is not brought
 * here: it answers from the generation it was refused from, whose date line says
 * it may miss later changes when it was made before the call, and keeping that
 * generation fresh is `variance index`'s job. `answeredAt` is the generation the answer came from. `again` reads a
 * generation made now and asks once more, and `still` looks once at what that
 * read gave, or with no subject at the generation `answeredAt` dates, when it
 * was made during the question and is not read again. Undefined when
 * nothing it read can have lagged the checkout, so the answer stands.
 */
export async function caughtUp<Answer>(
  answeredAt: string | undefined,
  started: number,
  again: () => Promise<Answer>,
  still?: (subject?: Answer) => Promise<boolean>,
): Promise<CaughtUp<Answer> | undefined> {
  if (answeredAt === undefined) return undefined;
  const reused = madeBefore(answeredAt, started);
  const unread = (unseen: string): CaughtUp<Answer> => ({ footer: snapshotLine(answeredAt, unseen), unseen });
  // A file saved during a read may or may not be in it. It is not read again, so
  // one read is what a request costs at most, and the next question reads.
  if (!reused) return (await still?.()) === true ? unread(MOVED) : undefined;
  try {
    const subject = await again();
    const moved = (await still?.(subject)) === true;
    return { subject, ...(moved ? { unseen: MOVED } : {}) };
  } catch (failure) {
    // An answer from a reading that could not be brought up to date is no fact about the checkout.
    return unread(`the checkout could not be read again: ${messageOf(failure)}`);
  }
}

/**
 * Whether the generation dated `at` was made before the question that began at
 * `started`. A found answer from it is looked at again when `outlived`; a
 * refusal from it is not read again, and says so in its date line.
 */
export function madeBefore(at: string | undefined, started: number): boolean {
  return at !== undefined && Date.parse(at) < started;
}

/** Why an answer read again was still not compared. */
const MOVED = 'a file it rests on changed while it was read';

/**
 * What {@link caughtUp} asked again, and what an answer it could not bring up to date says.
 * The shape is the one `serve` from `@variance-authority/mcp` takes back from
 * its `again` hook, so a server hands it on as it is.
 */
export interface CaughtUp<Answer> {
  /** What the question was asked again of, brought up to date; absent when nothing could be read. */
  readonly subject?: Answer;
  /** The date line of an answer that could not be read again, saying why; a found answer's own date line says it from `unseen`. */
  readonly footer?: string;
  /** Why the checkout was not compared with the answer, for its date line; when no `subject` came back, `footer` opens with that line. */
  readonly unseen?: string;
}

/**
 * The line under an answer that found nothing: the date of the generation it
 * was read from (`at`), saying it may miss later changes when `unseen` says the
 * checkout was not compared with it, or `caught` says why it could not be.
 */
export function foundNothingFooter(caught: CaughtUp<unknown> | undefined, at: string | undefined, unseen: boolean): string | undefined {
  return at === undefined ? undefined : snapshotLine(at, caught?.unseen ?? unseen);
}

/**
 * The line under any other refusal, which carries a date only when the checkout
 * was not compared with what it came from (`unseen`), as {@link foundNothingFooter} words it.
 */
export function refusalFooter(at: string | undefined, unseen: boolean): string | undefined {
  return unseen ? foundNothingFooter(undefined, at, true) : undefined;
}

/**
 * The answer a question gives when what it threw is a {@link FoundNothing}, for
 * every surface that asks one — `variance ask`, `variance serve`, and this
 * package's binary and server — so a name nothing declares reads the same on
 * each: what was read and found nothing, then {@link foundNothingFooter}'s
 * line. Undefined for any other throw, which stays a refusal.
 */
export function foundNothingAnswer(thrown: unknown, caught: CaughtUp<unknown> | undefined, at: string | undefined, unseen: boolean): string | undefined {
  if (!(thrown instanceof FoundNothing)) return undefined;
  const dated = foundNothingFooter(caught, at, unseen);
  return dated === undefined ? thrown.message : `${thrown.message}\n${dated}`;
}

function messageOf(failure: unknown): string {
  return failure instanceof Error ? failure.message : String(failure);
}

/**
 * The line that dates a source answer. A generation read without comparing it
 * with the checkout may miss what changed since, so its line says that;
 * `unseen` as a sentence is why a comparison that was asked for was not made.
 */
export function snapshotLine(at: string, unseen: boolean | string): string {
  if (unseen === false) return `Snapshot ${at}.`;
  const why = unseen === true ? '' : ` (${unseen})`;
  return `Snapshot ${at} may miss later changes${why}: run \`variance index\`.`;
}
