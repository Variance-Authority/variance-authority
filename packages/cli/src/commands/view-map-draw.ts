// compass: variance-authority.reach.crossings
/**
 * The map drawn in the page: an SVG of the packages `view-map.ts` placed, the
 * control that colours them, the legend that counts them and the search.
 */

import { colourings, NODE, placed, sharedScope, type Colouring, type DrawnMap, type MapPackage, type Recorded } from './view-map.js';
import { address } from './view-rows.js';

/** What the reader chose, kept while they move between addresses. */
export interface Chosen {
  colour: string;
  find: string;
}

const LONGEST = 22;

const html = (tag: string, className: string, text = ''): HTMLElement => {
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

/** The map, with `selected` and its neighbours lit where one is named. */
export function mapOf(map: DrawnMap, recorded: ReadonlyMap<string, Recorded> | undefined, chosen: Chosen, selected?: string): HTMLElement {
  const ways = colourings(map, recorded);
  const { width, height, layers, at } = placed(map.packages);
  const scope = sharedScope(map.packages);
  const beside = new Set(map.packages.filter((held) => held.package === selected || held.takes.includes(selected ?? '')).flatMap((held) => (held.package === selected ? [held.package, ...held.takes] : [held.package])));

  const box = html('section', 'atlas');
  const bar = html('div', 'mapbar');
  const control = html('div', 'colour');
  control.setAttribute('role', 'group');
  control.setAttribute('aria-label', 'colour by');
  control.append(html('span', 'by', 'colour by'));
  const find = html('input', 'find vfilter') as HTMLInputElement;
  find.type = 'search';
  find.placeholder = 'find a package';
  find.setAttribute('aria-label', find.placeholder);
  find.value = chosen.find;
  bar.append(control, find);
  const hint = html('p', 'hint');
  const legend = html('ul', 'legend');

  const picture = svg('svg', { class: 'map', viewBox: `0 0 ${width} ${height}`, role: 'group', 'aria-label': 'packages by dependency layer' });
  for (const { layer, top, height: tall } of layers) {
    picture.append(svg('rect', { class: 'band', x: 0, y: top - 8, width, height: tall + 16, rx: 5 }), svg('text', { class: 'layer', x: 10, y: top + 20 }, `layer ${layer}`));
  }
  const line = (from: MapPackage, taken: string): string => {
    const [a, b] = [at.get(from.package)!, at.get(taken)];
    if (b === undefined) return '';
    const [x1, y1, x2] = [a.x + NODE.width / 2, a.y + NODE.height, b.x + NODE.width / 2];
    if (b.y < y1) {
      const under = Math.max(y1, b.y + NODE.height) + 24;
      return `M${x1} ${y1}C${x1} ${under} ${x2} ${under} ${x2} ${b.y + NODE.height}`;
    }
    const y2 = b.y;
    const bend = (y2 - y1) / 2;
    return `M${x1} ${y1}C${x1} ${y1 + bend} ${x2} ${y2 - bend} ${x2} ${y2}`;
  };
  const lines = (wanted: (from: string, taken: string) => boolean): string => map.packages.flatMap((held) => held.takes.filter((taken) => wanted(held.package, taken)).map((taken) => line(held, taken))).join('');
  // One path for every line, so a map of thousands of them is still one element.
  picture.append(svg('path', { class: selected === undefined ? 'takes' : 'takes off', d: lines(() => true) }));
  const drawn = map.packages.map((held) => {
    const { x, y } = at.get(held.package)!;
    const node = svg('a', { class: 'package', href: held.package === selected ? '#map' : `#${address('package', held.package)}`, transform: `translate(${x} ${y})`, 'data-package': held.package });
    if (held.package === selected) node.setAttribute('aria-current', 'true');
    const said = scope !== '' && held.package.startsWith(scope) ? held.package.slice(scope.length) : held.package;
    const fill = svg('g', {});
    const title = svg('title', {});
    node.append(title, svg('rect', { class: 'ground', width: NODE.width, height: NODE.height, rx: 3 }), fill, svg('rect', { class: 'edge', width: NODE.width, height: NODE.height, rx: 3 }), svg('text', { class: 'name', x: 8, y: 18 }, said.length > LONGEST ? `${said.slice(0, LONGEST - 1)}…` : said));
    return { held, node, fill, title };
  });
  if (selected !== undefined) picture.append(svg('path', { class: 'takes lit', d: lines((from, taken) => from === selected || taken === selected) }));
  picture.append(...drawn.map(({ node }) => node));

  const colour = (way: Colouring): void => {
    chosen.colour = way.id;
    control.querySelectorAll('button').forEach((button) => button.setAttribute('aria-pressed', String(button.dataset['way'] === way.id)));
    hint.textContent = way.hint;
    const counts = way.buckets.map(() => 0);
    for (const { held, node, fill, title } of drawn) {
      const parts = way.of(held);
      let x = 0;
      fill.replaceChildren(
        ...parts.flatMap(({ bucket, share }) => {
          counts[bucket]! += 1;
          const tone = way.buckets[bucket]!.colour;
          const [from, wide] = [x, share * NODE.width];
          x += wide;
          return tone === undefined ? [] : [svg('rect', { x: from, width: wide, height: NODE.height, fill: tone, opacity: 0.22 }), svg('rect', { x: from, y: NODE.height - 5, width: wide, height: 5, fill: tone })];
        }),
        ...(way.id === 'area' && held.area !== undefined ? [svg('text', { class: 'area', x: NODE.width - 6, y: 10 }, held.area)] : []),
      );
      const bucket = parts.map((part) => way.buckets[part.bucket]!.name).join(', ');
      node.dataset['bucket'] = bucket;
      node.classList.toggle('hollow', parts.every((part) => way.buckets[part.bucket]!.colour === undefined));
      title.textContent = `${held.package}\nlayer ${held.layer}, takes ${held.takes.length}\n${way.label}: ${bucket}`;
    }
    legend.replaceChildren(
      ...way.buckets.flatMap(({ name, colour: tone }, index) => {
        // A hollow bucket explains an outline, so it is named only where one is drawn.
        if (tone === undefined && counts[index] === 0) return [];
        const item = html('li', '');
        const swatch = html('i', tone === undefined ? 'swatch hollow' : 'swatch');
        if (tone !== undefined) swatch.style.background = tone;
        item.append(swatch, html('span', '', name), html('b', '', String(counts[index])));
        return [item];
      }),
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
    chosen.find = find.value;
    const wanted = find.value.trim().toLowerCase();
    for (const { held, node } of drawn) node.classList.toggle('off', wanted === '' ? selected !== undefined && !beside.has(held.package) : !held.package.toLowerCase().includes(wanted));
  };
  find.addEventListener('input', dim);
  colour(ways.find(({ id, absent }) => id === chosen.colour && absent === undefined) ?? ways[0]!);
  dim();
  const frame = html('div', 'mapframe');
  frame.append(picture);
  box.append(bar, hint, legend, frame);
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
.mapframe{overflow-x:auto}
svg.map{display:block;width:100%;min-width:64rem;height:auto;overflow:visible;padding:8px 0;box-sizing:content-box}
.map .band{fill:var(--panel);opacity:.55}
.map text{font-family:var(--mono);pointer-events:none}
.map .layer{fill:var(--quiet);font-size:10px}
.map .takes{fill:none;stroke:var(--quiet);stroke-width:1;opacity:.28}
.map .takes.off{opacity:.07}
.map .takes.lit{stroke:var(--orange);stroke-width:1.5;opacity:.85}
.map .ground{fill:var(--deep)}
.map .edge{fill:none;stroke:var(--hairline)}
.map .hollow .edge{stroke:var(--quiet);stroke-dasharray:3 3}
.map .name{fill:var(--ivory);font-size:10px}
.map .area{fill:var(--ivory);opacity:.75;font-size:8px;text-anchor:end}
.map .package{cursor:pointer;outline:none}
.map .package:hover .edge,.map .package:focus-visible .edge{stroke:var(--ivory);stroke-dasharray:none}
.map .package[aria-current=true] .edge{stroke:var(--orange);stroke-width:2;stroke-dasharray:none}
.map .package.off{opacity:.16}
`;
