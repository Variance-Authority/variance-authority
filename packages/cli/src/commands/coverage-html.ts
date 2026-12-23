// compass: variance-authority.reach.crossings
/**
 * `variance coverage --format html`: the answer as one page to browse.
 *
 * The page arranges what it is handed and computes nothing the answer does not
 * already hold: every figure is a field of {@link Coverage}, and every ratio is
 * the one the text prints. It is the visual review's page in its masthead, its
 * palette and its tables, because the two are read side by side on a pull
 * request, and it is inline for the same reason that page is: an artifact is
 * opened from a browser with nothing beside it.
 */

import type { FanInFile, OwnedFile } from '@variance-authority/sense/coverage-count';
import { kindRows } from './coverage-fan-in-text.js';
import { banded, coverageParts, files, grouped, leading, paired, ratio, short, sourceWhere, unparsed } from './coverage-summary.js';
import { CHANGE_STYLE, changeSection } from './coverage-html-change.js';
import { census, chip, section, text } from './report-html-elements.js';
import { MARK, PAGE } from './report-html-style.js';
import type { EntrySource, Unloaded } from './coverage-source.js';
import type { Coverage } from './coverage.js';

/** The answer as one self-contained page. */
export function coverageHtml(answer: Coverage): string {
  const title = answer.at === undefined ? 'coverage' : `coverage at ${short(answer.at)}`;
  return [
    '<!doctype html>',
    '<html lang="en"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width,initial-scale=1">',
    `<title>${text(`variance ${title}`)}</title>`,
    `<style>${PAGE}${STYLE}${CHANGE_STYLE}${NARROW}</style>`,
    '</head><body>',
    masthead(answer),
    '<main>',
    changeSection(answer),
    suites(answer),
    flatFiles(answer),
    kinds(answer),
    unloaded(answer),
    '</main>',
    `<script>${SCRIPT}</script>`,
    '</body></html>',
  ].join('\n');
}

function masthead(answer: Coverage): string {
  const { count } = answer;
  const lead = leading(count);
  const chips: string[] = [];
  if (answer.at !== undefined) chips.push(chip('commit', short(answer.at), answer.at));
  const recorded = answer.suites.filter((suite) => suite.from !== undefined).length;
  chips.push(chip('suites', `${recorded} of ${answer.suites.length} recorded`));
  const bases = [...new Set(answer.suites.flatMap((suite) => suite.base === undefined ? [] : [suite.base.commit]))];
  if (bases.length > 0) chips.push(chip('base', bases.map(short).join(' · '), bases.join('\n')));
  if (answer.source !== undefined) {
    chips.push(chip('source', files(answer.source.files), sourceWhere(answer.source)));
    if (answer.source.from !== undefined) chips.push(chip('from', answer.source.from, sourceWhere(answer.source)));
  }
  return (
    '<header>' +
    `<div class="brand">${MARK}<span>variance</span></div>` +
    `<h1 data-row="lead">${text(ratio(lead, count.regions))}<span>regions run</span>` +
    `<span class="more">${text(`${grouped(lead)} of ${grouped(count.regions)} regions in ${files(count.files)} the suites loaded${banded(answer)}`)}</span></h1>` +
    `<div class="chips">${chips.join('')}</div>` +
    regionBar([...ran(count), ['load', count.load, 'ran only at load'], ['none', count.none, 'nothing ran']]) +
    '</header>'
  );
}

type Part = readonly [name: string, regions: number, label: string, why?: string];

/** What cases ran, parted by the text they ran over where the count parts it, so the bar adds up to the lead. */
function ran(count: Coverage['count']): readonly Part[] {
  const { over } = count;
  if (over === undefined) return [['run', count.run, 'run by a case']];
  return [
    ['run', over.this, 'run over this text'],
    ['older', over.older, 'run over an older text'],
    ['unknown', over.notKnown, 'run over a text not known', over.why.join('\n')],
  ];
}

/** The regions as one bar of parts, each keyed with its count and, on hover, why. */
function regionBar(parts: readonly Part[]): string {
  return census(
    parts.map(([name, n, label, why]) => {
      const title = why === undefined || why === '' ? `${grouped(n)} ${label}` : `${grouped(n)} ${label}: ${why}`;
      return { name, n, title, key: `<span class="key ${name}" title="${text(title)}"><i></i><b>${grouped(n)}</b> ${text(label)}</span>` };
    }),
    'census',
  );
}

/* --- suites ----------------------------------------------------------------- */

function suites(answer: Coverage): string {
  const { count } = answer;
  const rows: string[] = [];
  for (const { suite, now } of paired(answer)) {
    const name = suite.suite ?? 'the record';
    const head = `<tr data-row="${text(`suite:${name}`)}"><td><code>${text(name)}</code></td><td>${kindMark(suite.kind)}</td>`;
    if (now === undefined) {
      rows.push(`${head}<td class="num nil" colspan="4">unrecorded</td><td></td></tr>`);
      continue;
    }
    const run = leading(now);
    const change = suite.base !== undefined
      ? `<span class="mark quiet" title="${text(suite.base.from)}">vs ${text(short(suite.base.commit))}</span>${coverageParts(suite.base.change).map(text).join(' · ')}`
      : suite.baseMissed !== undefined
        ? `<span class="nil">${text(suite.baseMissed)}</span>`
        : suite.recorded === undefined ? '' : `<span class="nil">recorded at ${text(short(suite.recorded))}</span>`;
    rows.push(
      `${head}<td class="num">${meter(run, count.regions)}${text(ratio(run, count.regions))}</td>` +
        `<td class="num">${grouped(run)}</td><td class="num">${grouped(now.load)}</td><td class="num">${grouped(now.regions)}</td>` +
        `<td>${change}</td></tr>`,
    );
  }
  const unjoined = count.unjoined === 0 ? '' : `<p class="note">${text(`${grouped(count.unjoined)} regions could not be joined across suites.`)}</p>`;
  return section(
    'Suites',
    `each over the ${grouped(count.regions)} regions any suite loaded`,
    table(['suite', 'kind', 'run', 'regions run', 'only at load', 'loaded', 'since the base'], rows, [2, 3, 4, 5]) + unjoined,
  );
}

/* --- kinds ------------------------------------------------------------------ */

function kinds(answer: Coverage): string {
  const { overlap } = answer.count;
  const fanIn = answer.fanIn;
  if (overlap === undefined && (fanIn === undefined || fanIn.kinds.length === 0)) return '';
  const parts: string[] = [];
  if (overlap !== undefined) {
    const rows = [
      `<tr data-row="kinds:several"><td>more than one kind</td><td class="num">${grouped(overlap.several)}</td></tr>`,
      ...Object.entries(overlap.alone).flatMap(([kind, regions]) =>
        regions === undefined ? [] : [`<tr data-row="${text(`kind:${kind}`)}"><td>${kindMark(kind)} alone</td><td class="num">${grouped(regions)}</td></tr>`],
      ),
    ];
    parts.push(table(['run by', 'regions'], rows, [1]));
  }
  if (fanIn !== undefined && fanIn.kinds.length > 0) {
    const [head, ...cells] = kindRows(fanIn);
    const rows = fanIn.kinds.map(({ kind }, at) =>
      `<tr data-row="${text(`fan-in:${kind ?? 'the record'}`)}"><td>${kindMark(kind)}</td>` +
      cells[at]!.slice(1).map((cell) => `<td class="num">${text(cell)}</td>`).join('') +
      '</tr>');
    parts.push(
      '<h3>Test files per region<span class="hint">how many test files call into each region a kind runs</span></h3>' +
        table(['kind', ...head!.slice(1).map((name) => (name === '' ? 'share' : name))], rows, [1, 2, 3, 4, 5, 6, 7]),
    );
  }
  // Folded: the census of kinds answers the repository, not the change, so it waits a tap away.
  return `<section id="Kinds"><details class="fold"><summary>Kinds<span class="hint">what each kind of test runs alone, and what several share</span></summary>${parts.join('')}</details></section>`;
}

/* --- packages and files ----------------------------------------------------- */

function flatFiles(answer: Coverage): string {
  const entered = new Map((answer.fanIn?.files ?? []).map((file) => [file.file, file]));
  const owned = answer.ownership ?? [];
  const search = '<input id="filter" type="search" placeholder="filter files" aria-label="filter files" autocomplete="off">';
  const listed = owned.length === 0 ? (answer.fanIn?.files ?? []) : [];
  const drawn: string[] = [];
  if (answer.entries !== undefined) {
    const byOwner = new Map<string, OwnedFile[]>();
    for (const file of owned) {
      const files = byOwner.get(file.owner);
      if (files === undefined) byOwner.set(file.owner, [file]);
      else files.push(file);
    }
    // Without `--packages` no file has an owner, so a package is its figure alone.
    const listOf = (from: string): readonly OwnedFile[] | undefined => (answer.ownership === undefined ? undefined : byOwner.get(from) ?? []);
    const blocks = [...answer.entries].sort((a, b) => unrun(b) - unrun(a)).map((entry) => {
      const block = pack(entry.from, 'missed' in entry ? `<span class="nil">${text(entry.missed)}</span>` : figure(entry.own), listOf(entry.from), entered);
      byOwner.delete(entry.from);
      return block;
    });
    // A file in no listed package belongs to the root; it is listed after every package.
    for (const [owner, list] of byOwner) blocks.push(pack(owner, `<span class="num nil">${files(list.length)}</span>`, list, entered));
    const hint = answer.ownership === undefined ? 'each over its own files' : 'each over its own files; open one for its files and the tests that cover them';
    drawn.push(section('Packages', hint, (owned.length === 0 ? '' : search) + blocks.join('')));
  }
  if (listed.length > 0) {
    const rows = listed.map((file) => fileRow(file.file, file.regions, file.run, undefined, file));
    drawn.push(section('Files', `${files(listed.length)} a suite loaded`, search + fileTable(rows, false)));
  }
  return drawn.join('');
}

/** The regions a package holds that no case ran; a package that could not be counted goes last. */
function unrun(entry: NonNullable<Coverage['entries']>[number]): number {
  return 'missed' in entry ? -1 : entry.own.regions - entry.own.ran;
}

function figure(own: EntrySource): string {
  return (
    `<span class="num">${meter(own.ran, own.regions)}<b>${text(ratio(own.ran, own.regions))}</b></span>` +
    `<span class="num px">${grouped(own.ran)} of ${grouped(own.regions)} regions</span>` +
    `<span class="num px">${files(own.files)}</span>`
  );
}

/** One package: its figure, and its files when the answer owns them, to open. */
function pack(from: string, shown: string, list: readonly OwnedFile[] | undefined, entered: ReadonlyMap<string, FanInFile>): string {
  const head = `<code>${text(from)}</code>${shown}`;
  if (list === undefined) return `<div class="package flat" data-row="${text(`package:${from}`)}">${head}</div>`;
  const rows = list.map((file) => fileRow(file.file, file.regions, file.run, file, entered.get(file.file)));
  return (
    '<details class="package">' +
    `<summary data-row="${text(`package:${from}`)}">${head}</summary>` +
    (rows.length === 0 ? '<p class="note">no file of it was recorded</p>' : fileTable(rows, true)) +
    '</details>'
  );
}

function fileTable(rows: readonly string[], owned: boolean): string {
  const head = owned
    ? ['file', 'run', 'regions', 'by its package', 'only by others', 'test files', 'by one test', 'by kind', 'share of time']
    : ['file', 'run', 'regions', 'test files', 'by one test', 'by kind', 'share of time'];
  const numbers = owned ? [1, 2, 3, 4, 5, 6, 8] : [1, 2, 3, 4, 6];
  return table(head, rows, numbers);
}

function fileRow(file: string, regions: number, run: number, owned: OwnedFile | undefined, fan: FanInFile | undefined): string {
  const cells = [
    `<td class="file">${text(file)}</td>`,
    `<td class="num">${meter(run, regions)}${text(ratio(run, regions))}</td>`,
    `<td class="num">${grouped(run)} / ${grouped(regions)}</td>`,
  ];
  if (owned !== undefined) {
    const others = Object.entries(owned.by).map(([owner, n]) => `${owner} ${grouped(n)}`).join('\n');
    cells.push(`<td class="num">${grouped(owned.own)}</td>`, `<td class="num"${others === '' ? '' : ` title="${text(others)}"`}>${grouped(owned.others)}</td>`);
  }
  cells.push(
    fan === undefined ? '<td class="num nil">—</td>' : `<td class="num">${grouped(fan.entered)}</td>`,
    fan === undefined ? '<td class="num nil">—</td>' : `<td class="num">${grouped(fan.one)}</td>`,
    `<td>${fan?.by === undefined ? '' : Object.entries(fan.by).flatMap(([kind, n]) => (n === undefined ? [] : [`<span class="mark band">${text(`${kind} ${grouped(n)}`)}</span>`])).join('')}</td>`,
    `<td class="num">${fan?.duration === undefined ? '<span class="nil">—</span>' : text(ratio(fan.duration, 1))}</td>`,
  );
  return `<tr data-row="${text(`file:${file}`)}">${cells.join('')}</tr>`;
}

/* --- what no suite loads ---------------------------------------------------- */

function unloaded(answer: Coverage): string {
  const { source } = answer;
  if (source === undefined) return answer.sourceMissed === undefined ? '' : section('Not loaded', `not counted, because ${answer.sourceMissed}`, '');
  if (source.unloaded.files === 0) return '';
  const { unloaded: none } = source;
  const rows = none.directories.map(
    (row) =>
      `<tr data-row="${text(`unloaded:${row.directory}`)}"><td class="file">${text(row.directory)}</td>` +
      `<td class="num">${grouped(row.files)}</td><td class="num">${grouped(row.lines)}</td><td class="num">${grouped(row.regions)}</td></tr>`,
  );
  const uncut = none.uncut === 0 ? '' : `<p class="note">${text(`${unparsed(none.uncut)}.`)}</p>`;
  return section('Not loaded', notLoaded(none), table(['directory', 'files', 'lines', 'regions'], rows, [1, 2, 3]) + uncut);
}

function notLoaded(none: Unloaded): string {
  return `${files(none.files)}, ${grouped(none.lines)} lines and ${grouped(none.regions)} regions no suite loaded`;
}

/* --- pieces ----------------------------------------------------------------- */

function table(head: readonly string[], rows: readonly string[], numbers: readonly number[]): string {
  const ths = head.map((name, at) => `<th${numbers.includes(at) ? ' class="num"' : ''}>${text(name)}</th>`).join('');
  return `<table><thead><tr>${ths}</tr></thead><tbody>${rows.map((row) => labelled(row, head, numbers)).join('')}</tbody></table>`;
}

/**
 * Each count cell named by its column, for a phone that stacks the cells and
 * hides the header. A cell spanning columns takes the first one's name.
 */
function labelled(row: string, head: readonly string[], numbers: readonly number[]): string {
  let at = 0;
  return row.replace(/<td(?<attributes>[^>]*)>/gu, (cell, attributes: string) => {
    const column = at;
    at += Number(/colspan="(?<span>\d+)"/u.exec(attributes)?.groups?.span ?? 1);
    const name = head[column];
    return numbers.includes(column) && name !== undefined ? `<td data-label="${text(name)}"${attributes}>` : cell;
  });
}

/** A ratio drawn as a short bar; nothing when there is nothing to divide. */
function meter(run: number, regions: number): string {
  if (regions === 0) return '';
  return `<span class="meter" aria-hidden="true"><i style="width:${((run / regions) * 100).toFixed(1)}%"></i></span>`;
}

function kindMark(kind: string | undefined): string {
  return kind === undefined ? '' : `<span class="mark area">${text(kind)}</span>`;
}

/** What only this page draws: the frame, the census parts, the meters and the packages. */
const STYLE = `
main{max-width:72rem;margin:0 auto;padding:1.5rem 1.25rem 4rem}
header{padding-inline:max(1.25rem,calc((100% - 72rem) / 2 + 1.25rem))}
h1 span:first-of-type{font-weight:400;color:var(--quiet);font-size:13px}
.seg.run,.key.run i{background:var(--green)}
.seg.older,.key.older i{background:var(--green);opacity:.45}
.seg.unknown,.key.unknown i{background:var(--quiet)}
.seg.load,.key.load i{background:var(--warm)}
.seg.none{background:var(--charcoal);box-shadow:inset 0 0 0 1px var(--hairline)}
.key.none i{background:var(--hairline)}
.key{cursor:default}
.meter{display:inline-block;width:3rem;height:4px;margin-right:.5rem;vertical-align:middle;
border-radius:2px;background:var(--charcoal);overflow:hidden}
.meter i{display:block;height:100%;background:var(--green)}
#filter{width:100%;max-width:24rem;margin:0 0 .75rem;background:var(--panel);border:1px solid var(--hairline);
border-radius:5px;color:var(--ivory);font:12px/1.6 var(--mono);padding:.35rem .5rem}
#filter::placeholder{color:var(--warm)}
.package{border-bottom:1px solid var(--hairline)}
.package summary,.package.flat{display:flex;gap:1.25rem;align-items:baseline;padding:.45rem .25rem}
.package summary{list-style:none;cursor:pointer}
.package summary::-webkit-details-marker{display:none}
.package summary::before{content:'▸';color:var(--warm);width:.75rem}
.package[open] summary::before{content:'▾'}
.package summary:hover{background:var(--panel)}
.package summary code,.package.flat code{flex:1;font-size:12px}
.package summary b,.package.flat b{color:var(--ivory)}
.package table{margin:0 0 1rem}
details.fold>summary{display:flex;align-items:baseline;cursor:pointer;list-style:none;font-size:11px;letter-spacing:.18em;
text-transform:uppercase;color:var(--warm);margin:2.25rem 0 .5rem}
details.fold>summary::-webkit-details-marker{display:none}
details.fold>summary::before{content:'▸';margin-right:.5rem}
details.fold[open]>summary::before{content:'▾'}
`;

/** The phone's layout, last so it overrides every section's own rules. */
const NARROW = `
@media (max-width:700px){
header{position:static}
main{padding:1rem 1rem 3rem}
table,thead,tbody,tr,td{display:block}
thead{display:none}
tr{padding:.45rem 0;border-bottom:1px solid var(--hairline)}
td{border:0;padding:.1rem 0;text-align:left}
td:empty{display:none}
td[data-label]::before{content:attr(data-label) ' ';color:var(--quiet)}
.package summary,.package.flat{flex-wrap:wrap;gap:.25rem .75rem}
.package summary code,.package.flat code{flex-basis:100%}
.file,code{overflow-wrap:anywhere}
.brand,.chip,.key,.mark,.hint,.file,.note,th,td,table,h2,h1 .more,h1 span,code,#filter,.package summary,details.fold>summary{font-size:12px}
.hint{display:block;margin:.2rem 0 0;letter-spacing:0;text-transform:none}
.suites .suite{grid-template-columns:1fr auto;row-gap:.3rem}
.suites .suite b{white-space:nowrap}
.suites .suite .diverge,.suites .suite .moves{grid-column:1/3}
.moves{white-space:normal}
h2,h3,details.fold>summary{flex-wrap:wrap}
}
`;

/** Filtering by path opens each package that holds a match, and shuts the rest again. */
const SCRIPT = `
const filter=document.getElementById('filter');
if(filter)filter.addEventListener('input',()=>{
const q=filter.value.trim().toLowerCase();
for(const row of document.querySelectorAll('tr[data-row^="file:"]'))row.classList.toggle('hidden',q!==''&&!row.dataset.row.toLowerCase().includes(q));
for(const box of document.querySelectorAll('details.package')){
const any=box.querySelector('tr[data-row^="file:"]:not(.hidden)')!==null;
box.open=q!==''&&any;box.classList.toggle('hidden',q!==''&&!any);}
});
`;
