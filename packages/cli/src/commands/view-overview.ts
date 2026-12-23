// compass: variance-authority.reach.crossings
import { codeUnitOrder } from '@variance-authority/core/segment';
import { address, html, percentOf, written } from '@variance-authority/report/map';
import { many } from './prose-counts.js';
import { evidenceFigures, type EvidenceFile, type EvidenceRows } from './view-evidence-data.js';
import type { TestSuite } from './view-tests.js';

const NUMBER = new Intl.NumberFormat('en-US');
const milliseconds = (value: number): string => written(value, 'ms');

/** What the figures were recorded from, and what they say nothing about. */
export interface OverviewScope {
  readonly suite: string;
  readonly commit?: string | undefined;
  readonly testFiles?: number | undefined;
  readonly cases?: number | undefined;
  /** Every recorded suite; no figure here counts any but `suite`. */
  readonly suites: readonly TestSuite[];
  /** Each suite whose record could not be used, and why. */
  readonly left?: readonly string[] | undefined;
}

function link(text: string, to: string): HTMLAnchorElement {
  const item = html('a', 'go', text) as HTMLAnchorElement;
  item.href = to;
  return item;
}

export function finding(label: string, figure: string, reading: string): HTMLElement {
  const card = html('section', 'overview-card');
  card.append(html('h2', '', label), html('strong', 'overview-figure', figure), html('p', '', reading));
  return card;
}

/** Each suite the figures leave out, and why. */
export const leftOut = (left: readonly string[]): HTMLElement => html('p', '', `Not counted: ${left.join('; ')}.`);

function scopeCard({ suite, commit, testFiles, cases, suites, left = [] }: OverviewScope): HTMLElement {
  const others = suites.flatMap(({ name, cases: held }) => name === undefined || name === suite || held === 0 ? [] : [{ name, held }]);
  const counts = [...(testFiles === undefined ? [] : [many(testFiles, 'test file', NUMBER.format)]), ...(cases === undefined ? [] : [many(cases, 'case', NUMBER.format)])];
  const recorded = [counts.join(', '), ...(commit === undefined ? [] : [`recorded at commit ${commit}`])].filter((part) => part !== '').join(', ');
  const card = finding('Recorded suite', suite, recorded === '' ? '' : `${recorded}.`);
  card.classList.add('overview-scope');
  if (others.length > 0) {
    const named = new Intl.ListFormat('en-US').format(others.map(({ name, held }) => `${name} (${many(held, 'case', NUMBER.format)})`));
    const note = html('p', '', `The figures on this page leave out ${named}. To report another suite, run `);
    note.append(html('code', '', `variance view --suite ${others[0]!.name}`), '.');
    card.append(note);
  }
  if (left.length > 0) card.append(leftOut(left));
  card.append(link('Run metadata', '#run-metadata'));
  return card;
}

function ranking(title: string, rows: readonly EvidenceFile[], valueOf: (row: EvidenceFile) => number, format: (value: number) => string, kind: 'test' | 'module'): HTMLElement | undefined {
  const top = rows.map((row) => ({ path: row.path, value: valueOf(row) })).filter(({ value }) => value > 0)
    .sort((a, b) => b.value - a.value || codeUnitOrder(a.path, b.path)).slice(0, 3);
  if (top.length === 0) return undefined;
  const list = html('ol', 'overview-ranking');
  for (const { path, value } of top) {
    const line = html('li', '');
    const name = link(path, `#${address(kind, path)}`);
    name.title = path;
    line.append(name, html('strong', '', format(value)));
    list.append(line);
  }
  const card = html('section', 'overview-card');
  card.append(html('h2', '', title), list);
  return card;
}

/** The findings of one suite's record. */
export const runOverview = (rows: EvidenceRows | undefined, scope: OverviewScope): HTMLElement => overviewOf(rows, scopeCard(scope));

/** Findings from the same recorded regions and file costs the evidence view uses, closed by `from`: what they were recorded from. */
export function overviewOf(rows: EvidenceRows | undefined, from: HTMLElement): HTMLElement {
  const root = html('div', 'run-overview');
  const { weight: regions = 0, entered = 0, share } = evidenceFigures(rows?.coverage ?? []);
  const spend = (rows?.cost ?? []).filter(({ before, weight }) => before !== undefined && weight !== undefined);
  const { weight: total } = evidenceFigures(spend);
  const before = spend.reduce((time, row) => time + row.before!, 0);
  const coverage = finding('Recorded regions entered', share === undefined ? 'Unavailable' : `${share}%`,
    regions > 0 ? `${NUMBER.format(entered)} of ${NUMBER.format(regions)} recorded regions entered. ${NUMBER.format(regions - entered)} unentered.`
      : 'The record has no regions to count.');
  const timing = finding('Share of file time before cases', total === undefined || total === 0 ? 'Unavailable' : `${percentOf(before, total)}%`,
    total === undefined ? 'The record has no measured phases before cases.'
      : `${milliseconds(before)} before cases out of ${milliseconds(total)} summed across files with phase timings. Longer files contribute more to this share.`);
  if (rows !== undefined) {
    coverage.append(link('Explore coverage', `#${address('evidence-folder', 'coverage/')}`));
    timing.append(link('Explore test cost', `#${address('evidence-folder', 'cost/')}`));
  }
  const slow = ranking('Highest-cost test files', rows?.cost ?? [], ({ weight }) => weight ?? 0, milliseconds, 'test');
  const gaps = ranking('Source files with the most unentered regions', rows?.coverage ?? [], ({ weight, entered }) => (weight ?? 0) - (entered ?? 0), NUMBER.format, 'module');
  root.append(coverage, timing, ...[slow, gaps].filter((card) => card !== undefined), from);
  return root;
}

export const OVERVIEW_STYLE = `
.run-overview{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:1rem}
.overview-card{margin:0;padding:1.15rem 1.25rem;background:var(--panel);border:1px solid var(--hairline);border-radius:6px;min-width:0}
.overview-scope{grid-column:1/-1}
.overview-scope .overview-figure{font-size:1.35rem}
.overview-card h2{color:var(--ivory);font-size:.92rem;letter-spacing:normal;text-transform:none;margin:0 0 .45rem}
.overview-card p{margin:.5rem 0 .7rem}
.overview-figure{display:block;color:var(--ivory);font-size:clamp(1.7rem,4vw,2.7rem);line-height:1.15}
.overview-ranking{list-style:none;padding:0;margin:.6rem 0 0}
.overview-ranking li{display:flex;justify-content:space-between;align-items:baseline;gap:1rem;padding:.45rem 0;border-bottom:1px solid var(--hairline)}
.overview-ranking li a{min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.overview-ranking li strong{white-space:nowrap}
@media(max-width:680px){.run-overview{grid-template-columns:minmax(0,1fr)}}
`;
