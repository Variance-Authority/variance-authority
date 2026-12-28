import { readFile } from 'node:fs/promises';
import { generationSourceIndex, readNamedTree, readSearchForAnswer, readWorkspaceForAnswer, workspaceGeneration, type AnsweringOptions, type Unopened } from '@variance-authority/help';
import { answerSearch, concurrent, concurrentOf, containment, containmentOf, declarationLookupsOf, discover, formatConcurrent, formatContainment, formatLanded, importingOf, intersection, landed, landedOf, namesWanted, plannedIn, sinceIn, type Containment, type Help, type SearchAnswer, searchIndexOf, searchNames, searchQuestionOf } from '@variance-authority/help/tools';
import { spellingOf, type Tool, type Tree } from '@variance-authority/mcp/tools';
import { refreshViews } from '@variance-authority/sense/commit-runs';
import { sourceIndexPath } from '@variance-authority/sense/source-index';
import { taintFile as readTaintFile, type Taint } from '@variance-authority/sense/taint';
import { messageOf } from '../config-values.js';
import { OperatorError } from '../exit.js';
import { invocationOf } from './asking.js';
import { measuredMainline } from './mainline-selected.js';
import type { AskRequest, SourceReadOptions, Sourced } from './ask.js';

/**
 * How `variance ask` reads the generation `variance index` published for a question about the code.
 *
 * Source questions read the published workspace value in place, decoding only
 * the names, docs and sites they need. The tool `@variance-authority/help`
 * publishes answers each question over that same generation.
 */

/** A source answer not yet given, and the generation it will be given from. */
export interface Answering {
  readonly answer: () => string;
  /** The answer as data, for the questions that have a shape: `search` and `containment`. */
  readonly data?: () => SearchAnswer | Containment;
  readonly at: string | undefined;
  /** True when the reading was opened at its age and nothing compared it with the checkout. */
  readonly unseen?: boolean;
  /** The published files that were there and did not open; absent when none failed. */
  readonly unopened?: readonly Unopened[];
}

export async function wholeSource(
  read: NonNullable<AskRequest['source']>,
  tool: Tool<Help>,
  input: Readonly<Record<string, unknown>>,
  reading: SourceReadOptions,
): Promise<Answering> {
  const root = process.cwd();
  const sourced = await read(root, reading);
  const tree = reading.tree === true ? sourced.tree?.() : undefined;
  // The tree names files from the graph's root, which a nested workspace sits
  // below, so a tool that reads it is told the offset, as the server tells it.
  const drawn = tree === undefined ? {} : { tree, sourceIndex: generationSourceIndex(sourced.help, root, sourceIndexPath(root)) };
  return {
    answer: () => tool.run(sourced.help, input, invocationOf({ ...drawn, root })),
    data: () => searchNames(searchIndexOf(sourced.help), searchQuestionOf(input, spellingOf(invocationOf({ root }))), tree, root, importingOf(sourced.help, root), declarationLookupsOf(sourced.help, root)),
    at: workspaceGeneration(sourced.help),
  };
}

export async function searchSource(
  root: string,
  input: Readonly<Record<string, unknown>>,
  options: SourceReadOptions,
): Promise<Answering> {
  let tree: Tree | undefined;
  const read = await readSearchForAnswer(root, {
    index: sourceIndexPath(root),
    ...(options.changed === undefined ? {} : { changed: options.changed }),
    ...(options.taints === undefined ? {} : { taints: options.taints }),
    ...(options.justAnswer === true ? { justAnswer: true } : {}),
    ...(options.tree === true ? { tree: (drawn: Tree) => { tree = drawn; } } : {}),
  });
  const { index, compared, help, unopened } = read;
  const spell = spellingOf(invocationOf({ root }));
  const importing = importingOf(help, root);
  const declarations = declarationLookupsOf(help, root);
  return {
    answer: () => answerSearch(index, input, tree, root, importing, spell, declarations),
    data: () => searchNames(index, searchQuestionOf(input, spell), tree, root, importing, declarations),
    at: index.generation?.generatedAt,
    unseen: !compared,
    ...(unopened === undefined ? {} : { unopened }),
  };
}

/**
 * `discover` answers from no workspace value, but every one of its sets needs
 * the tree, and `declares` and most `imports` ask each file's names of the
 * source index it was published from; both come from the generation `reading`
 * opens, which dates the answer.
 */
export async function discoverSource(root: string, input: Readonly<Record<string, unknown>>, reading: SourceReadOptions): Promise<Answering> {
  const { at, ...read } = await readNamedTree(root, answeringOf(root, reading));
  return { answer: () => discover.run(undefined, input, invocationOf({ ...read, root })), at };
}

/**
 * `intersection` asks each of its questions over one reading: the workspace
 * value the name questions read, the tree when any question names a path, and
 * the published source index when a `discover` among them reads names.
 */
export async function intersectionSource(
  root: string,
  input: Readonly<Record<string, unknown>>,
  reading: SourceReadOptions,
): Promise<Answering> {
  const sourced = await readSource(root, reading);
  const tree = sourced.tree?.();
  const sourceIndex = namesWanted(input, tree) ? generationSourceIndex(sourced.help, root, sourceIndexPath(root)) : undefined;
  const drawn = { ...(tree === undefined ? {} : { tree }), ...(sourceIndex === undefined ? {} : { sourceIndex }) };
  return {
    answer: () => intersection.run(sourced.help, input, invocationOf({ ...drawn, root })),
    at: workspaceGeneration(sourced.help),
  };
}

/** One of `RECORDED`, asked of the checkout at `root`: only the runs over uncommitted edits are laid over the record before it, and no generation dates it. */
export async function rootedSource(tool: Tool<unknown>, root: string, input: Readonly<Record<string, unknown>>): Promise<Answering> {
  await refreshViews(root);
  return { answer: () => tool.run(undefined, input, invocationOf({ root })), at: undefined };
}

export async function readSource(root: string, options: SourceReadOptions = {}): Promise<Sourced> {
  let tree: Tree | undefined;
  const help = await readWorkspaceForAnswer(root, {
    ...answeringOf(root, options),
    ...(options.tree === true ? { tree: (drawn: Tree) => { tree = drawn; } } : {}),
  });
  return { help, tree: () => tree };
}

/** What the reader is asked for: the generation the question's flags name, without the tree. */
function answeringOf(root: string, options: SourceReadOptions): AnsweringOptions {
  return {
    index: sourceIndexPath(root),
    ...(options.changed === undefined ? {} : { changed: options.changed }),
    ...(options.taints === undefined ? {} : { taints: options.taints }),
    ...(options.justAnswer === true ? { justAnswer: true } : {}),
  };
}

export async function readTaint(path: string): Promise<Taint> {
  try {
    return await readTaintFile(path);
  } catch (error) {
    throw new OperatorError(`--taint-file ${path} could not be read: ${messageOf(error)}`, { cause: error });
  }
}

/** Read the editor/orchestrator answer without asking Git to rediscover it. */
export async function readChanged(path: string): Promise<readonly string[]> {
  let text: string;
  try {
    text = await readFile(path, 'utf8');
  } catch (error) {
    throw new OperatorError(`--changed-file ${path} could not be read: ${messageOf(error)}`, { cause: error });
  }
  return text.split(/\r?\n/).map((line) => line.trim()).filter((line) => line !== '');
}

/** `containment` reads git and the workspace list, so it has no generation to date it by. */
export function containmentSource(root: string, input: Readonly<Record<string, unknown>>): Answering {
  const figures = containmentOf(root, input);
  return { answer: () => formatContainment(figures), data: () => figures, at: undefined };
}

/** `concurrent` reads git, so it has no generation to date it by; it measures from the mainline this checkout's selection names. */
export async function concurrentSource(root: string, input: Readonly<Record<string, unknown>>): Promise<Answering> {
  const now = Date.now();
  const read = concurrentOf(root, await measuredMainline(root), sinceIn(input, now), plannedIn(input));
  return { answer: () => formatConcurrent(read, now, spellingOf(invocationOf({ root }))), at: undefined };
}

/** `landed`: what landed on an area on the mainline `concurrent` reads, joined to the record `covering` reads. */
export async function landedSource(root: string, input: Readonly<Record<string, unknown>>): Promise<Answering> {
  const read = landedOf(root, input, (await measuredMainline(root)).ref);
  // The record's half reads `covering`'s modules, which no other question loads.
  const { landedRecords } = await import('./landed-record.js');
  const records = await landedRecords(root, read);
  return { answer: () => formatLanded(read, records), at: undefined };
}

/**
 * The questions that read Git, each with the reader that answers it: dispatch
 * answers from it, and the listing names these questions as reading Git.
 */
export const GIT_READERS: Readonly<Record<string, (root: string, input: Readonly<Record<string, unknown>>) => Answering | Promise<Answering>>> = {
  [containment.name]: containmentSource,
  [concurrent.name]: concurrentSource,
  [landed.name]: landedSource,
};
