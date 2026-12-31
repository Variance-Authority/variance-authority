// compass: variance-authority.reach.crossings
/**
 * `variance coverage --at-load`: what modules use while they load, the most
 * test files first.
 *
 * What a module's imports ran is listed apart from what the setup ran, since
 * the first is the module's own to defer and the second is paid once per test
 * file whatever that file imports. Neither list carries a threshold; the JSON
 * holds every row.
 */

import type { LoadUse, LoadUses } from '@variance-authority/sense/coverage-count';
import { grouped, table } from './coverage-summary.js';

/** How many uses each list names; the JSON has every one. */
const NAMED_USES = 20;

const NOTHING = 'no recorded module called, constructed or extended anything of the project or its packages as it loaded';

const DID = { call: 'called', new: 'constructed', extends: 'extended' } as const;

export function atLoadLines(loads: LoadUses | undefined): readonly string[] {
  if (loads === undefined) return [];
  if (loads.uses.length + loads.setup.length === 0) return [NOTHING, ...unreadLines(loads)];
  const lines: string[] = [];
  for (const { title, uses } of lists(loads)) {
    if (uses.length === 0) continue;
    lines.push(`${title}: ${tally(uses)}`, ...table([['  at', 'test files', '', 'name', 'from'], ...uses.slice(0, NAMED_USES).map(row).map(([at, ...rest]) => [`  ${at}`, ...rest])]));
    if (uses.length > NAMED_USES) lines.push(`  ${more(uses)}`);
  }
  return [...lines, ...unreadLines(loads)];
}

export function atLoadMarkdown(loads: LoadUses | undefined): readonly string[] {
  if (loads === undefined) return [];
  if (loads.uses.length + loads.setup.length === 0) return ['', NOTHING, ...unreadLines(loads).flatMap((line) => ['', line])];
  const lines = ['', '<details><summary>What modules ran as they loaded</summary>'];
  for (const { title, uses } of lists(loads)) {
    if (uses.length === 0) continue;
    lines.push('', `**${title}**: ${tally(uses)}`, '', '| At | Test files |  | Name | From |', '|---|--:|---|---|---|');
    lines.push(...uses.slice(0, NAMED_USES).map(row).map(([at, files, did, name, from]) => `| \`${at}\` | ${files} | ${did} | \`${name}\` | ${from === '' ? '' : `\`${from}\``} |`));
    if (uses.length > NAMED_USES) lines.push('', more(uses));
  }
  lines.push(...unreadLines(loads).flatMap((line) => ['', line]), '', '</details>');
  return lines;
}

function lists({ uses, setup }: LoadUses) {
  return [{ title: 'run as an imported module loads', uses }, { title: 'run as the setup loads', uses: setup }];
}

function row(use: LoadUse): readonly [string, string, string, string, string] {
  return [`${use.file}:${use.line}`, grouped(use.testFiles), use.conditional === true ? `maybe ${DID[use.kind]}` : DID[use.kind], use.name, use.from ?? ''];
}

function tally(uses: readonly LoadUse[]): string {
  const files = new Set(uses.map((use) => use.file)).size;
  return `${grouped(uses.length)} in ${grouped(files)} ${files === 1 ? 'file' : 'files'}`;
}

function more(uses: readonly LoadUse[]): string {
  return `${grouped(uses.length - NAMED_USES)} more: \`--format json\``;
}

function unreadLines({ unread, unplaced }: LoadUses): readonly string[] {
  return [
    ...(unplaced.length === 0 ? [] : [`not on the import graph, so what they import may stand in the wrong list: ${unplaced.slice(0, 3).join(', ')}${unplaced.length > 3 ? ` and ${grouped(unplaced.length - 3)} more: \`--format json\`` : ''}`]),
    ...(unread.length === 0 ? [] : [`not read, so what they run as they load is not known: ${unread.slice(0, 3).map(({ file, why }) => `${file} (${why})`).join(', ')}${unread.length > 3 ? ` and ${grouped(unread.length - 3)} more: \`--format json\`` : ''}`]),
  ];
}
