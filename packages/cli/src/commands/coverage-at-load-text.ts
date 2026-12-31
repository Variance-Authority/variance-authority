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
import { code } from './comment-text.js';
import { grouped, table } from './coverage-summary.js';
import { listed, many } from './prose-counts.js';

/** How many uses each list names; the JSON has every one. */
const NAMED_USES = 20;

const NOTHING = 'no recorded module called, constructed or extended anything of the project or its packages as it loaded';

const DID = { call: 'called', new: 'constructed', extends: 'extended' } as const;

export function atLoadLines(loads: LoadUses | undefined): readonly string[] {
  if (loads === undefined) return [];
  if (lists(loads).every(({ uses }) => uses.length === 0)) return [NOTHING, ...unreadLines(loads)];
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
  if (lists(loads).every(({ uses }) => uses.length === 0)) return ['', NOTHING, ...unreadLines(loads).flatMap((line) => ['', line])];
  const lines = ['', '<details><summary>What modules ran as they loaded</summary>'];
  for (const { title, uses } of lists(loads)) {
    if (uses.length === 0) continue;
    lines.push('', `**${title}**: ${tally(uses)}`, '', '| At | Test files |  | Name | From |', '|---|--:|---|---|---|');
    lines.push(...uses.slice(0, NAMED_USES).map(row).map(([at, files, did, name, from]) => `| ${cell(at)} | ${files} | ${did} | ${cell(name)} | ${from === '' ? '' : cell(from)} |`));
    if (uses.length > NAMED_USES) lines.push('', more(uses));
  }
  lines.push(...unreadLines(loads).flatMap((line) => ['', line]), '', '</details>');
  return lines;
}

/** A name is the source's own text, which may hold a backtick or a bar. */
function cell(text: string): string {
  return code(text).replaceAll('|', '\\|');
}

function lists({ uses, setup }: LoadUses) {
  if (setup === undefined) return [{ title: 'run as a module loads', uses }];
  return [{ title: 'run as an imported module loads', uses }, { title: 'run as the setup loads', uses: setup }];
}

function row(use: LoadUse): readonly [string, string, string, string, string] {
  return [`${use.file}:${use.line}`, grouped(use.testFiles), use.conditional === true ? `maybe ${DID[use.kind]}` : DID[use.kind], use.name, use.from ?? ''];
}

function tally(uses: readonly LoadUse[]): string {
  return `${grouped(uses.length)} in ${many(new Set(uses.map((use) => use.file)).size, 'file', grouped)}`;
}

function more(uses: readonly LoadUse[]): string {
  return `${grouped(uses.length - NAMED_USES)} more: \`--format json\``;
}

function unreadLines({ setup, unread, unplaced }: LoadUses): readonly string[] {
  return [
    ...(setup === undefined ? ['what only the setup loaded is not told apart: no source tree that holds a setup file was read'] : []),
    ...(unplaced.length === 0 ? [] : [`not in the source tree, so what only they import may stand with the setup: ${listed(unplaced)}`]),
    ...(unread.length === 0 ? [] : [`not read, so what they run as they load is not known: ${listed(unread.map(({ file, why }) => `${file} (${why})`))}`]),
  ];
}
