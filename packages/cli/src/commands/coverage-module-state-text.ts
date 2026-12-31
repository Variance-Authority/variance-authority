// compass: variance-authority.reach.crossings
/**
 * `variance coverage --module-state`: the top-level bindings that recorded
 * functions write, by file, each with its writes.
 *
 * What the reading cannot see is printed under every answer, an empty one
 * included: a binding that is not listed is not proved unwritten.
 */

import type { ModuleState, StateBinding, StateWrite } from '@variance-authority/sense/coverage-count';
import { grouped, table } from './coverage-summary.js';
import { listed, many } from './prose-counts.js';

/** How many bindings are named; the JSON has every one. */
const NAMED_BINDINGS = 20;
/** How many writes a binding's row names. */
const NAMED_WRITES = 5;

const TITLE = 'module state that functions write';
const NOTHING = 'no recorded function was seen to write a top-level binding of its module';
const UNSEEN = 'not seen: a value changed through another name or by a function it was handed to, and a method called on anything but a variable declared as an array, a Map, a Set, a WeakMap or a WeakSet';

export function moduleStateLines(state: ModuleState | undefined): readonly string[] {
  if (state === undefined) return [];
  const { bindings } = state;
  if (bindings.length === 0) return [NOTHING, `  ${UNSEEN}`, ...unreadLines(state)];
  return [
    `${TITLE}: ${tally(bindings)}`,
    ...table([['  at', 'name', 'writes'], ...bindings.slice(0, NAMED_BINDINGS).map((one) => [`  ${place(one)}`, one.name, writes(one)])]),
    ...(bindings.length > NAMED_BINDINGS ? [`  ${more(bindings)}`] : []),
    `  ${UNSEEN}`,
    ...unreadLines(state),
  ];
}

export function moduleStateMarkdown(state: ModuleState | undefined): readonly string[] {
  if (state === undefined) return [];
  const { bindings } = state;
  if (bindings.length === 0) return ['', `${NOTHING}; ${UNSEEN}`, ...unreadLines(state).flatMap((line) => ['', line])];
  return [
    '', '<details><summary>Module state that functions write</summary>',
    '', `**${TITLE}**: ${tally(bindings)}`, '', '| At | Name | Writes |', '|---|---|---|',
    ...bindings.slice(0, NAMED_BINDINGS).map((one) => `| \`${place(one)}\` | \`${one.name}\` | ${writes(one)} |`),
    ...(bindings.length > NAMED_BINDINGS ? ['', more(bindings)] : []),
    '', UNSEEN, ...unreadLines(state).flatMap((line) => ['', line]), '', '</details>',
  ];
}

function place({ file, line }: StateBinding): string {
  return `${file}:${line}`;
}

function writes({ writes: all }: StateBinding): string {
  const named = all.slice(0, NAMED_WRITES).map((one) => `${did(one)} ${one.line}`).join(', ');
  return all.length > NAMED_WRITES ? `${named} and ${grouped(all.length - NAMED_WRITES)} more` : named;
}

function did({ kind, method }: StateWrite): string {
  return kind === 'assign' ? 'assigned' : method ?? 'member';
}

function tally(bindings: readonly StateBinding[]): string {
  const files = new Set(bindings.map((one) => one.file)).size;
  return `${grouped(bindings.length)} in ${many(files, 'file', grouped)}`;
}

function more(bindings: readonly StateBinding[]): string {
  return `${grouped(bindings.length - NAMED_BINDINGS)} more: \`--format json\``;
}

function unreadLines({ unread }: ModuleState): readonly string[] {
  if (unread.length === 0) return [];
  return [`not read, so what they write is not known: ${listed(unread.map(({ file, why }) => `${file} (${why})`))}${unread.length > 3 ? ': `--format json`' : ''}`];
}
