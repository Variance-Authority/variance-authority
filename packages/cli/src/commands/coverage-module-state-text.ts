// compass: variance-authority.reach.crossings
/**
 * `variance coverage --module-state`: the top-level bindings that recorded
 * functions write, by file, each with its writes.
 *
 * What the reading cannot see is printed under every answer, an empty one
 * included: a binding that is not listed is not proved unwritten.
 */

import type { ModuleState, StateBinding, StateWrite } from '@variance-authority/sense/coverage-count';
import { cell, grouped, inFiles, moreInJson, notRead, table } from './coverage-summary.js';

/** How many bindings are named; the JSON has every one. */
const NAMED_BINDINGS = 20;
/** How many writes a binding's row names. */
const NAMED_WRITES = 5;

const TITLE = 'module state that functions write';
const NOTHING = 'no recorded function was seen to write a top-level binding of its module';
const UNSEEN = 'not seen: a value changed through another name or by a function it was handed to, a write in a field or a static block of a top-level class, a method named by a computed key, and a method called on anything but a variable declared with a new array, Map, Set, WeakMap or WeakSet';

export function moduleStateLines(state: ModuleState | undefined): readonly string[] {
  if (state === undefined) return [];
  const { bindings } = state;
  if (bindings.length === 0) return [NOTHING, `  ${UNSEEN}`, ...unreadLines(state)];
  return [
    `${TITLE}: ${inFiles(bindings)}`,
    ...table([['  at', 'name', 'writes'], ...bindings.slice(0, NAMED_BINDINGS).map((one) => [`  ${place(one)}`, one.name, writes(one)])]),
    ...(bindings.length > NAMED_BINDINGS ? [`  ${moreInJson(bindings, NAMED_BINDINGS)}`] : []),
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
    '', `**${TITLE}**: ${inFiles(bindings)}`, '', '| At | Name | Writes |', '|---|---|---|',
    ...bindings.slice(0, NAMED_BINDINGS).map((one) => `| ${cell(place(one))} | ${cell(one.name)} | ${writes(one)} |`),
    ...(bindings.length > NAMED_BINDINGS ? ['', moreInJson(bindings, NAMED_BINDINGS)] : []),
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

function unreadLines({ unread }: ModuleState): readonly string[] {
  return notRead(unread, 'what they write');
}
