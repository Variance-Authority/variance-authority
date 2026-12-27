// compass: variance-authority.reach.crossings
/**
 * `variance coverage --bridges`: the files recorded calls fan into and out of.
 *
 * Two lists, because the two are split differently: a file with code of its
 * own is crossed by calling it, and a barrel by importing a name through it.
 * A file with code says how many values it exports, since only one with
 * several can be split between them.
 * Each is ordered by its narrower side and names ten; the JSON holds every file.
 */

import { notPrepared } from '@variance-authority/help/tools';
import type { Bridge, Bridges } from '@variance-authority/sense/coverage-count';
import { grouped, ratio, table } from './coverage-summary.js';

/** How many files each list names; the JSON has every file. */
const NAMED_FILES = 10;
const SIDES = ['callers', 'reached', 'pairs crossed', '', 'cases'] as const;
const EXPORTS_SAID = 'exports: a file with two or more can be split between them; a file with one holds everything behind it';

export function bridgesLines(bridges: Bridges | undefined): readonly string[] {
  if (bridges === undefined) return [];
  const lines = notRead(bridges);
  for (const { title, header: columns, named, cells, note } of lists(bridges)) {
    lines.push(title, ...table([columns, ...named.map(cells)].map(([file, ...rest]) => [`  ${file}`, ...rest])));
    if (note !== undefined) lines.push(`  ${note}`);
  }
  return [...lines, ...closing(bridges)];
}

export function bridgesMarkdown(bridges: Bridges | undefined): readonly string[] {
  if (bridges === undefined) return [];
  const lines = ['', '<details><summary>🌉 Files recorded calls fan into and out of</summary>', '', ...notRead(bridges)];
  for (const { title, header, named, cells, note } of lists(bridges)) {
    lines.push('', `**${title}**`, '', `| ${header.map((cell) => cell || ' ').join(' | ')} |`, `|---|${header.slice(1).map(() => '--:').join('|')}|`);
    lines.push(...named.map(cells).map(([file, ...rest]) => `| \`${file}\` | ${rest.join(' | ')} |`));
    if (note !== undefined) lines.push('', note);
  }
  return [...lines, '', ...closing(bridges), '', '</details>'];
}

interface List {
  readonly title: string;
  readonly header: readonly string[];
  readonly named: readonly Bridge[];
  readonly cells: (bridge: Bridge) => readonly string[];
  readonly note?: string;
}

function lists({ own, barrels }: Bridges): readonly List[] {
  const said = [
    { title: 'bridges: files whose own code was called and called on', header: ['file', 'exports', ...SIDES], bridges: own, cells: ownCells, note: EXPORTS_SAID },
    { title: 'bridges: barrels a called name was imported through', header: ['file', ...SIDES], bridges: barrels, cells: (bridge: Bridge) => [bridge.file, ...sides(bridge)] },
  ];
  return said.flatMap(({ title, bridges, ...rest }) => (bridges.length === 0 ? [] : [{ ...rest, title: `${title}${shown(bridges)}`, named: bridges.slice(0, NAMED_FILES) }]));
}

function shown(bridges: readonly Bridge[]): string {
  return bridges.length <= NAMED_FILES ? '' : `, ${NAMED_FILES} of ${grouped(bridges.length)}`;
}

/** `?` where the index names no export: the file has one, since another file called it. */
function ownCells(bridge: Bridge): readonly string[] {
  return [bridge.file, bridge.exports === undefined ? '?' : grouped(bridge.exports.length), ...sides(bridge)];
}

function sides({ callers, reached, pairs, cases }: Bridge): readonly string[] {
  return [grouped(callers), grouped(reached), `${grouped(pairs)} of ${grouped(callers * reached)}`, ratio(pairs, callers * reached), grouped(cases)];
}

function notRead({ missed }: Bridges): string[] {
  return missed.map(({ suite, reason }) => `bridges: ${suite === undefined ? 'the record' : `suite ${suite}`} was not read: its journeys are ${notPrepared(reason)}`);
}

function closing({ cases, own, barrels, unseen, missed }: Bridges): readonly string[] {
  if (cases === 0 && missed.length > 0) return [];
  return [
    ...(own.length + barrels.length === 0 ? ['bridges: no file was seen called from two files and calling on into two'] : []),
    ...(unseen === 0 ? [] : [`${grouped(unseen)} more ${unseen === 1 ? 'file imports two and is' : 'files import two and are'} imported by two, and ${unseen === 1 ? 'was' : 'were'} not seen crossed on both sides, which does not show that no call crosses there`]),
  ];
}
