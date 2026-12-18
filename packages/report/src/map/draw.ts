// compass: variance-authority.report
/**
 * A picture of the map drawn in the page: an SVG of its boxes, the
 * control that colours them, the legend that counts them and the search.
 */

import { colourings, placed, type Colouring, type Read } from './colour.js';
import { sharedScope, TYPE_ONLY, type Box, type DrawnMap, type Picture } from './code-map.js';
import { address } from './rows.js';

/** What the reader chose, kept while they move between addresses. */
export interface Chosen {
  colour: string;
}

/** How wide a letter of a name is, so a name is cut where its box ends. */
const LETTER = 6.9;
/** The most packages a search names under the box that holds them. */
const NAMED = 12;

/** An element of `className` that says `text`. */
export const html = (tag: string, className: string, text = ''): HTMLElement => {
  const made = document.createElement(tag);
  made.className = className;
  made.textContent = text;
  return made;
};

function svg(tag: string, attributes: Readonly<Record<string, string | number>>, text = ''): SVGElement {
  const made = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [name, value] of Object.entries(attributes)) made.setAttribute(name, String(value));
  if (text !== '') made.textContent = text;
  return made;
}

/** The way back up from a picture, the checkout first. */
export function trail(steps: readonly (readonly [name: string, to: string])[]): HTMLElement {
  const made = html('nav', 'trail');
  made.setAttribute('aria-label', 'where this is');
  steps.forEach(([name, to], at) => {
    const link = html('a', 'go', name) as HTMLAnchorElement;
    link.href = `#${to}`;
    made.append(...(at === 0 ? [] : [' › ']), link);
  });
  return made;
}

/** One entry of the legend: what `swatch` stands for, and how many there are. */
function legendItem(swatch: HTMLElement, name: string, count: number): HTMLElement {
  const item = html('li', '');
  item.append(swatch, html('span', '', name), html('b', '', String(count)));
  return item;
}

/** `name` as it fits in a box: a path keeps its end, and every other name its start. */
const fitted = ({ kind, name }: Box, scope: string, wide: number): string => {
  const longest = Math.floor((wide - 14) / LETTER);
  const said = scope !== '' && name.startsWith(scope) ? name.slice(scope.length) : name;
  if (said.length <= longest) return said;
  return kind === 'folder' ? `…${said.slice(1 - longest)}` : `${said.slice(0, longest - 1)}…`;
};

/** `picture`, with the box at `selected` and its neighbours lit where one is named. */
export function mapOf(picture: Picture, map: DrawnMap, read: Read, chosen: Chosen, selected?: string): HTMLElement {
  const { boxes } = picture;
  const ways = colourings(picture, map, read);
  const { width, height, wide, tall, rows, at } = placed(picture);
  const scope = sharedScope(map.packages.map((held) => held.package));
  const beside = new Set(boxes.filter(({ key, takes }) => key === selected || takes.has(selected ?? '')).flatMap(({ key, takes }) => (key === selected ? [key, ...takes.keys()] : [key])));

  const box = html('section', 'atlas');
  const bar = html('div', 'mapbar');
  const control = html('div', 'colour');
  control.setAttribute('role', 'group');
  control.setAttribute('aria-label', 'colour by');
  control.append(html('span', 'by', 'colour by'));
  const find = html('input', 'find vfilter') as HTMLInputElement;
  find.type = 'search';
  find.placeholder = picture.kind === 'folders' ? 'find a folder' : 'find a package';
  find.setAttribute('aria-label', find.placeholder);
  bar.append(control, find);
  const hint = html('p', 'hint');
  const legend = html('ul', 'legend');
  const found = html('ul', 'found');

  const drawing = svg('svg', { class: 'map', viewBox: `0 0 ${width} ${height}`, role: 'group', 'aria-label': picture.label });
  for (const { label, top, height: deep } of rows) {
    drawing.append(svg('rect', { class: 'band', x: 0, y: top - 8, width, height: deep + 16, rx: 5 }), svg('text', { class: 'layer', x: 10, y: top + 20 }, label));
  }
  const byKey = new Map(boxes.map((held) => [held.key, held]));
  const line = (from: string, taken: string, typeOnly: boolean): string => {
    const [a, b] = [at.get(from)!, at.get(taken)!];
    const [x1, y1, x2] = [a.x + wide / 2, a.y + tall, b.x + wide / 2];
    if (b.y < y1) {
      const other = byKey.get(taken)!;
      const overlapsValue = a.y === b.y && typeOnly && other.takes.has(from) && !other.typeOnlyTakes?.has(from);
      const under = Math.max(y1, b.y + tall) + (overlapsValue ? 8 : 24);
      return `M${x1} ${y1}C${x1} ${under} ${x2} ${under} ${x2} ${b.y + tall}`;
    }
    const bend = (b.y - y1) / 2;
    return `M${x1} ${y1}C${x1} ${y1 + bend} ${x2} ${b.y - bend} ${x2} ${b.y}`;
  };
  const edges = boxes.flatMap(({ key, takes, typeOnlyTakes }) =>
    [...takes].map(([taken, count]) => ({ key, taken, count, typeOnly: typeOnlyTakes?.has(taken) === true })));
  const most = edges.reduce((high, { count }) => Math.max(high, count), 1);
  const typeOnlyCount = edges.filter(({ typeOnly }) => typeOnly).length;
  // Batch by width and stroke style so thousands of lines stay a few elements.
  const lines = (className: string, wanted: (edge: (typeof edges)[number]) => boolean, distinguishTypes = false): SVGElement[] =>
    [1, 2, 3].flatMap((step) => (distinguishTypes ? [false, true] : [undefined]).flatMap((typeOnly) => {
      const drawn = edges.filter((edge) => (most === 1 ? 1 : Math.ceil((edge.count / most) * 3)) === step
        && (typeOnly === undefined || typeOnly === edge.typeOnly) && wanted(edge));
      return drawn.length === 0 ? [] : [svg('path', { class: `${className} w${step}${typeOnly ? ' type-only' : ''}`, d: drawn.map(({ key, taken, typeOnly }) => line(key, taken, typeOnly)).join('') })];
    }));
  drawing.append(...lines(selected === undefined ? 'takes' : 'takes off', () => true, typeOnlyCount > 0));
  const drawn = boxes.map((held) => {
    const { x, y } = at.get(held.key)!;
    const node = svg('a', { class: `box ${held.kind}`, href: `#${held.key === selected ? picture.address : held.address}`, transform: `translate(${x} ${y})`, 'data-key': held.key });
    if (held.key === selected) node.setAttribute('aria-current', 'true');
    const fill = svg('g', {});
    const title = svg('title', {});
    node.append(title, svg('rect', { class: 'ground', width: wide, height: tall, rx: 3 }), fill, svg('rect', { class: 'edge', width: wide, height: tall, rx: 3 }), svg('text', { class: 'name', x: 8, y: 18 }, fitted(held, scope, wide)), ...(held.note === undefined ? [] : [svg('text', { class: 'note', x: 8, y: 32 }, held.note)]));
    return { held, node, fill, title };
  });
  if (selected !== undefined) drawing.append(...lines('takes lit', ({ key, taken }) => key === selected || taken === selected, typeOnlyCount > 0));
  const marked = svg('g', {});
  drawing.append(marked, ...drawn.map(({ node }) => node));

  const colour = (way: Colouring): void => {
    chosen.colour = way.id;
    control.querySelectorAll('button').forEach((button) => button.setAttribute('aria-pressed', String(button.dataset['way'] === way.id)));
    hint.textContent = way.hint;
    const counts = way.buckets.map(() => 0);
    const marks = way.marks;
    const strengthOf = ({ key, taken }: (typeof edges)[number]): number => (selected === undefined || key === selected || taken === selected ? marks?.strength(key, taken) ?? 0 : 0);
    marked.replaceChildren(...[1, 2, 3, 4].flatMap((step) => lines(`mark s${step}`, (edge) => Math.ceil(strengthOf(edge) * 4) === step)));
    for (const { held, node, fill, title } of drawn) {
      const parts = way.of(held);
      let x = 0;
      fill.replaceChildren(
        ...parts.flatMap(({ bucket, share }) => {
          counts[bucket]! += 1;
          const tone = way.buckets[bucket]!.colour;
          const [from, part] = [x, share * wide];
          x += part;
          return tone === undefined ? [] : [svg('rect', { x: from, width: part, height: tall, fill: tone, opacity: 0.22 }), svg('rect', { x: from, y: tall - 5, width: part, height: 5, fill: tone })];
        }),
        ...(way.id === 'area' && held.kind === 'package' && held.area !== undefined ? [svg('text', { class: 'area', x: wide - 6, y: 10 }, held.area)] : []),
      );
      const bucket = parts.map((part) => way.buckets[part.bucket]!.name).join(', ');
      node.dataset['bucket'] = bucket;
      node.classList.toggle('hollow', parts.every((part) => way.buckets[part.bucket]!.colour === undefined));
      title.textContent = `${held.name}${held.note === undefined ? '' : `\n${held.note}`}\nlayer ${held.layer}, takes ${held.takes.size}\n${way.label}: ${bucket}`;
    }
    legend.replaceChildren(
      ...way.buckets.flatMap(({ name, colour: tone }, index) => {
        // A hollow bucket explains an outline, so it is named only where one is drawn.
        if (tone === undefined && counts[index] === 0) return [];
        const swatch = html('i', tone === undefined ? 'swatch hollow' : 'swatch');
        if (tone !== undefined) swatch.style.background = tone;
        return [legendItem(swatch, name, counts[index]!)];
      }),
      ...(typeOnlyCount === 0 ? [] : [legendItem(html('i', 'swatch type-only'), TYPE_ONLY, typeOnlyCount)]),
      ...(marks === undefined ? [] : [legendItem(html('i', 'swatch mark'), marks.name, edges.filter((edge) => strengthOf(edge) > 0).length)]),
    );
  };
  for (const way of ways) {
    const button = html('button', '', way.label) as HTMLButtonElement;
    button.type = 'button';
    button.dataset['way'] = way.id;
    button.disabled = way.absent !== undefined;
    if (way.absent !== undefined) button.title = way.absent;
    button.addEventListener('click', () => colour(way));
    control.append(button);
  }
  const dim = (): void => {
    const wanted = find.value.trim().toLowerCase();
    const matches = (name: string): boolean => name.toLowerCase().includes(wanted);
    for (const { held, node } of drawn) node.classList.toggle('off', wanted === '' ? selected !== undefined && !beside.has(held.key) : !matches(held.name) && !held.packages.some(matches));
    // An area holds packages nobody sees, so the ones a search finds in it are named.
    const inside = wanted === '' ? [] : boxes.filter(({ kind }) => kind === 'area').flatMap(({ packages }) => packages.filter(matches));
    found.replaceChildren(
      ...inside.slice(0, NAMED).map((name) => {
        const [item, link] = [html('li', ''), html('a', 'go', name) as HTMLAnchorElement];
        link.href = `#${address('package', name)}`;
        item.append(link);
        return item;
      }),
      ...(inside.length > NAMED ? [html('li', '', `and ${inside.length - NAMED} more`)] : []),
    );
  };
  find.addEventListener('input', dim);
  const first = ways.filter(({ absent }) => absent === undefined);
  const asked = chosen.colour;
  colour(first.find(({ id }) => id === asked) ?? first[0]!);
  // What this picture cannot colour by is still what the reader chose for the next.
  chosen.colour = asked;
  dim();
  const frame = html('div', 'mapframe');
  frame.append(drawing);
  box.append(bar, found, hint, legend, frame);
  return box;
}

/** The style of the map, beside the code that names its classes. */
export const MAP_STYLE = `
.mapbar{display:flex;flex-wrap:wrap;gap:.6rem 1.5rem;align-items:center;margin:0 0 .4rem}
.mapbar .vfilter{margin:0;max-width:16rem}
.colour{display:flex;flex-wrap:wrap;gap:.25rem;align-items:center;font-size:12px}
.colour .by{color:var(--quiet);margin-right:.35rem}
.colour button{all:unset;cursor:pointer;padding:.25rem .6rem;border:1px solid var(--hairline);border-radius:5px;color:var(--quiet)}
.colour button:hover,.colour button:focus-visible{color:var(--ivory)}
.colour button:focus-visible{outline:2px solid var(--ivory);outline-offset:1px}
.colour button[aria-pressed=true]{color:var(--ivory);background:var(--charcoal);border-color:var(--quiet)}
.colour button:disabled{cursor:not-allowed;color:var(--warm);border-style:dashed}
.atlas{margin:0 0 2rem}
.atlas .hint{color:var(--quiet);font-size:12px;margin:0 0 .4rem}
.legend{display:flex;flex-wrap:wrap;gap:.3rem 1.1rem;list-style:none;margin:0 0 1rem;padding:0;font-size:12px}
.legend li{display:flex;align-items:center;gap:.4rem}
.legend b{color:var(--quiet);font-weight:400;font-variant-numeric:tabular-nums}
.swatch{width:12px;height:12px;border-radius:2px}
.swatch.hollow{border:1px dashed var(--quiet);box-sizing:border-box}
.swatch.mark{height:0;border-top:2px dashed var(--mark);border-radius:0}
.swatch.type-only{height:0;border-top:1px dashed var(--quiet);border-radius:0}
.atlas{--mark:#e24d8b}
.found{display:flex;flex-wrap:wrap;gap:.2rem 1rem;list-style:none;margin:0 0 .6rem;padding:0;font-size:12px}
.found:empty{display:none}
.trail{font-size:12px;color:var(--quiet);margin:0 0 .8rem}
.down{font:inherit;background:none;border:0;border-bottom:1px dotted var(--quiet);color:inherit;cursor:pointer;margin-left:1.2rem;padding:0}
.trail~h2{scroll-margin-top:3.5rem}
.mapframe{overflow-x:auto}
svg.map{display:block;width:100%;min-width:64rem;height:auto;overflow:visible;padding:8px 0 36px;box-sizing:content-box}
.map .band{fill:var(--panel);opacity:.55}
.map text{font-family:var(--mono);pointer-events:none}
.map .layer{fill:var(--quiet);font-size:10px}
.map .takes{fill:none;stroke:var(--quiet);stroke-width:1;opacity:.28}
.map .takes.type-only{stroke-dasharray:3 2}
.map .takes.off{opacity:.07}
.map .takes.lit{stroke:var(--orange);stroke-width:1.5;opacity:.85}
.map .takes.w2{stroke-width:2.5}
.map .takes.w3{stroke-width:5}
.map .mark{fill:none;stroke:var(--mark);stroke-width:1;stroke-dasharray:5 3;opacity:.25}
.map .mark.s2{opacity:.5}
.map .mark.s3{stroke-width:1.5;opacity:.8}
.map .mark.s4{stroke-width:2.5;opacity:1}
.map .ground{fill:var(--deep)}
.map .edge{fill:none;stroke:var(--hairline)}
.map .hollow .edge{stroke:var(--quiet);stroke-dasharray:3 3}
.map .name{fill:var(--ivory);font-size:10px}
.map .note{fill:var(--quiet);font-size:8.5px}
.map text.area{fill:var(--ivory);opacity:.75;font-size:8px;text-anchor:end}
.map .box{cursor:pointer;outline:none}
.map .box:hover .edge,.map .box:focus-visible .edge{stroke:var(--ivory);stroke-dasharray:none}
.map .box[aria-current=true] .edge{stroke:var(--orange);stroke-width:2;stroke-dasharray:none}
.map .box.off{opacity:.16}
`;
