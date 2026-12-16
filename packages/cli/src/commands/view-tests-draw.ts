// compass: variance-authority.reach.crossings
/**
 * The picture of the recorded cases drawn in the page: a row of cases to each
 * size or span of time, the widest the one with the most cases or the most time,
 * and the controls that choose which.
 */

import { CATEGORIES, REST } from './view-map-colour.js';
import { html } from './view-map-draw.js';
import { address } from './view-rows.js';
import { written } from './view-table.js';
import { leftOut, shapeOf, type Rows, type ViewTests } from './view-tests.js';

type Width = 'count' | 'took';

/** What the reader chose, kept while they move between addresses. */
export interface ChosenShape {
  rows: Rows;
  width: Width;
}

const ROWS: readonly (readonly [Rows, string])[] = [['size', 'code entered'], ['time', 'time taken']];
const WIDTHS: readonly (readonly [Width, string])[] = [['count', 'number of cases'], ['took', 'total time']];
const HINT: Readonly<Record<Rows, string>> = {
  size: 'how much of the repository each case ran: one source file, several in one package, or several packages',
  time: 'how long each case took, as its runner timed it',
};

const total = (values: readonly number[]): number => values.reduce((sum, value) => sum + value, 0);
const cases = (count: number): string => `${count.toLocaleString('en-US')} ${count === 1 ? 'case' : 'cases'}`;
/** Minutes past one, and under it as a cell of the case list writes it. */
const spent = (ms: number): string => (ms >= 60_000 ? `${(ms / 60_000).toFixed(1)} min` : written(ms, 'ms'));
const share = (part: number, whole: number): string => {
  const percent = whole === 0 ? 0 : (100 * part) / whole;
  return percent > 0 && percent < 1 ? '<1%' : `${Math.round(percent)}%`;
};

/** What a suite is called; a checkout that declares none has one run. */
export const suiteName = (name: string | undefined): string => name ?? 'the recorded run';

/** Each suite's colour: the five with the most cases have one of their own, whatever is drawn. */
function coloursOf({ suites }: ViewTests): readonly string[] {
  const ranked = suites.map((_, at) => at).sort((a, b) => suites[b]!.cases - suites[a]!.cases || a - b);
  return suites.map((_, at) => CATEGORIES[ranked.indexOf(at)] ?? REST);
}

/** The cases of `tests`, or those whose test file is in package `within`. */
export function shapeElement(tests: ViewTests, chosen: ChosenShape, within?: string): HTMLElement {
  const box = html('section', 'shape');
  const colours = coloursOf(tests);
  const control = (label: string, named: readonly (readonly [string, string])[], pressed: string, choose: (id: string) => void): HTMLElement => {
    const group = html('div', 'colour');
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', label);
    group.append(html('span', 'by', label));
    for (const [id, name] of named) {
      const button = html('button', '', name) as HTMLButtonElement;
      button.type = 'button';
      button.setAttribute('aria-pressed', String(id === pressed));
      if (id === 'size' && tests.unsized !== undefined) {
        button.disabled = true;
        button.title = tests.unsized;
      }
      button.addEventListener('click', () => {
        choose(id);
        draw();
        box.querySelector<HTMLElement>(`[aria-label="${label}"] [aria-pressed=true]`)!.focus();
      });
      group.append(button);
    }
    return group;
  };

  const draw = (): void => {
    const by: Rows = tests.unsized === undefined ? chosen.rows : 'time';
    const shape = shapeOf(tests, by, within);
    const whole = { count: total(shape.flatMap(({ count }) => count)), took: total(shape.flatMap(({ took }) => took)) };
    const most = Math.max(...shape.map((row) => total(row[chosen.width])));
    const bar = html('div', 'mapbar');
    bar.append(
      control('rows by', ROWS, by, (id) => (chosen.rows = id as Rows)),
      control('width by', WIDTHS, chosen.width, (id) => (chosen.width = id as Width)),
    );
    const legend = html('ul', 'legend');
    tests.suites.forEach(({ name }, at) => {
      const count = total(shape.map((row) => row.count[at]!));
      if (count === 0) return;
      const swatch = html('i', 'swatch');
      swatch.style.background = colours[at]!;
      const item = html('li', '');
      item.append(swatch, html('span', '', suiteName(name)), html('b', '', count.toLocaleString('en-US')));
      legend.append(item);
    });
    const tiers = html('div', 'tiers');
    for (const row of shape) {
      const [count, took] = [total(row.count), total(row.took)];
      const tier = html(count === 0 ? 'div' : 'a', 'tier');
      if (count > 0) (tier as HTMLAnchorElement).href = `#${address('tier', [by, row.name, ...(within === undefined ? [] : [within])].join('/'))}`;
      const filled = html('span', 'tierbar');
      filled.style.width = `${most === 0 ? 0 : (100 * total(row[chosen.width])) / most}%`;
      row[chosen.width].forEach((value, at) => {
        if (value === 0) return;
        const part = html('i', '');
        part.style.cssText = `flex-grow:${value};background:${colours[at]!}`;
        part.title = `${suiteName(tests.suites[at]!.name)}: ${cases(row.count[at]!)}, ${row.timed[at] === 0 ? 'no time' : spent(row.took[at]!)}`;
        filled.append(part);
      });
      const track = html('span', 'tiertrack');
      track.append(filled);
      tier.append(html('span', 'tiername', row.name), track, html('span', 'tiersaid', `${cases(count)} · ${share(count, whole.count)}`), html('span', 'tiersaid', count > 0 && total(row.timed) === 0 ? 'no time' : `${spent(took)} · ${share(took, whole.took)}`));
      tiers.append(tier);
    }
    const { nothing, unpackaged, untimed } = leftOut(tests, by, within);
    const without = `${cases(untimed)} that ${untimed === 1 ? 'carries' : 'carry'} no time`;
    const out = [
      ...(nothing === 0 ? [] : [`${cases(nothing)} that entered no recorded function`]),
      ...(unpackaged === 0 ? [] : [`${cases(unpackaged)} that ran several files, none of them in a package`]),
      ...(untimed === 0 || by === 'size' ? [] : [without]),
    ];
    // Rows by code hold an untimed case and print a time it adds nothing to.
    const left = [...(out.length === 0 ? [] : [`Left out: ${out.join(', and ')}.`]), ...(untimed === 0 || by === 'time' ? [] : [`The times do not count ${without}.`])];
    box.replaceChildren(
      bar,
      html('p', 'hint', tests.unsized === undefined ? HINT[by] : `${HINT[by]}; how much code each ran is not known, because ${tests.unsized}`),
      ...(whole.count === 0 ? [html('p', 'empty', left.length > 0 ? 'No case has a row here.' : within === undefined ? 'No case is recorded.' : 'No recorded case has its test file in this package.')] : [legend, tiers]),
      ...(left.length === 0 ? [] : [html('p', 'left', left.join(' '))]),
    );
  };
  draw();
  return box;
}

/** The style of the picture, beside the code that names its classes. */
export const TESTS_STYLE = `
.shape{margin:0 0 2rem}
.shape .hint,.shape .left{color:var(--quiet);font-size:12px;margin:0 0 .6rem}
.tier{display:grid;grid-template-columns:9.5rem minmax(8rem,1fr) 10rem 9rem;gap:0 1rem;align-items:center;padding:1px .5rem;border-radius:3px;font-size:12px;color:var(--ivory)}
a.tier:hover,a.tier:focus-visible{background:var(--panel)}
div.tier{color:var(--quiet)}
.tiertrack{display:flex;justify-content:center;height:32px}
.tierbar{display:flex;gap:2px;min-width:2px}
.tierbar i{display:block;min-width:1px;flex-basis:0}
.tiersaid{text-align:right;color:var(--quiet);font-variant-numeric:tabular-nums}
@media(max-width:48rem){.tier{grid-template-columns:1fr 1fr;padding-block:.35rem}.tiertrack{grid-column:1/-1;grid-row:2}.tiername{grid-column:1/-1}.tiertrack~.tiersaid{text-align:left}}
`;
