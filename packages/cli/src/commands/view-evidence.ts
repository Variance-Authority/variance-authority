// compass: variance-authority.reach.crossings
import { hierarchy, treemap } from 'd3-hierarchy';
import { address, html, REST, tableOf, written, type Tab } from '@variance-authority/report/map';
import { many } from './prose-counts.js';
import { evidenceChildren, type EvidenceGroup, type EvidenceRows } from './view-evidence-data.js';

const NUMBER = new Intl.NumberFormat('en-US');
/** The paint the Map gives a package no test entered. */
const NONE = { label: 'none entered', paint: REST, ink: '#181b1d' } as const;
/** Finer near the top than the Map's quarters: well-entered directories would otherwise share one paint. */
const BANDS = [
  { below: 50, label: '<50%', paint: '#3b2b35' },
  { below: 75, label: '50–<75%', paint: '#603a3a' },
  { below: 85, label: '75–<85%', paint: '#844b32' },
  { below: 90, label: '85–<90%', paint: '#805d2e' },
  { below: 95, label: '90–<95%', paint: '#236961' },
  { below: Infinity, label: '95–100%', paint: '#8bc2a5', ink: '#181b1d' },
] as const;

type Measure = keyof EvidenceRows;

function humanValue(weight: number, measure: Measure): string {
  return measure === 'cost' ? written(weight, 'ms') : many(weight, 'region', NUMBER.format);
}

function button(text: string, action: () => void): HTMLButtonElement {
  const item = html('button', '', text) as HTMLButtonElement;
  item.type = 'button';
  item.addEventListener('click', action);
  return item;
}

function folderAddress(measure: Measure, folder: string): string {
  return address('evidence-folder', `${measure}/${folder}`);
}

function groupAddress(group: EvidenceGroup, measure: Measure): string {
  return group.folder ? folderAddress(measure, group.path) : address(measure === 'coverage' ? 'module' : 'test', group.path);
}

function fileLink(group: EvidenceGroup, measure: Measure): HTMLAnchorElement {
  const link = html('a', 'go', group.path) as HTMLAnchorElement;
  link.href = `#${groupAddress(group, measure)}`;
  return link;
}

function legend(): HTMLElement {
  const list = html('ul', 'evidence-legend');
  list.setAttribute('aria-label', 'Share entered');
  for (const { label, paint } of [NONE, ...BANDS]) {
    const item = html('li', '', label);
    item.style.setProperty('--swatch', paint);
    list.append(item);
  }
  return list;
}

function table(groups: readonly EvidenceGroup[], measure: Measure): HTMLElement {
  return tableOf({
    id: 'evidence-children', label: 'Directories and files', hint: 'Blank cells have no recorded reading.',
    count: groups.length,
    columns: [
      { name: 'path', at: (row) => groups[row]!.folder ? groups[row]!.name + '/' : groups[row]!.path, link: (row) => groupAddress(groups[row]!, measure) },
      { name: measure === 'coverage' ? 'recorded regions' : 'test cost, ms', at: (row) => groups[row]!.weight },
      ...(measure === 'coverage' ? [
        { name: 'regions entered', at: (row: number) => groups[row]!.entered },
        { name: 'share entered, %', at: (row: number) => groups[row]!.share },
      ] : []),
    ],
  });
}

type Tile = { readonly children: readonly EvidenceTile[] } | EvidenceTile;
/** A folder or a file, and what is directly inside a folder. */
interface EvidenceTile extends EvidenceGroup { readonly children: readonly EvidenceGroup[] }

const HEADER = 20;
const drawable = (groups: readonly EvidenceGroup[]) => groups.filter(({ weight }) => weight !== undefined && weight > 0);

/** Each group and what is directly inside it, outer before inner; a part with no room is left out. */
function rectangles(groups: readonly EvidenceTile[], width: number, height: number) {
  const root = hierarchy<Tile | EvidenceGroup>({ children: groups }, (node) => 'children' in node ? [...node.children] : undefined)
    .sum((node) => 'weight' in node && !('children' in node && node.children.length > 0) ? node.weight ?? 0 : 0);
  return treemap<Tile | EvidenceGroup>().size([width, height]).paddingTop(({ depth }) => depth === 1 ? HEADER : 0)(root).descendants()
    .flatMap(({ data, depth, children, x0, x1, y0, y1 }) => 'path' in data && (depth === 1 || (x1 > x0 && y1 > y0)) ? [{ data, children, x0, x1, y0, y1 }] : []);
}

function tiles(canvas: HTMLElement, groups: readonly EvidenceTile[], measure: Measure, open: (path: string) => void): void {
  if (!canvas.isConnected) return;
  const { clientWidth, clientHeight } = canvas;
  const parts: HTMLElement[] = [];
  for (const { data, children, x0, x1, y0, y1 } of rectangles(groups, clientWidth, clientHeight)) {
    const target = data.folder ? button('', () => open(data.path)) : fileLink(data, measure);
    const value = humanValue(data.weight!, measure);
    const share = data.share === undefined ? undefined : `${data.share}%`;
    const text = `${data.path}${data.folder ? '/' : ''} · ${value}${share === undefined ? '' : ` · ${share} entered (${NUMBER.format(data.entered!)} of ${NUMBER.format(data.weight!)})`}`;
    const width = x1 - x0;
    const height = y1 - y0;
    const outer = children !== undefined && height > HEADER;
    target.className = outer ? 'evidence-tile outer' : 'evidence-tile';
    target.style.cssText = `left:${x0}px;top:${y0}px;width:${width}px;height:${height}px`;
    const band = data.share === undefined ? undefined : data.entered === 0 ? NONE : BANDS.find(({ below }) => data.share! < below);
    if (band !== undefined) {
      target.style.setProperty('--fill', band.paint);
      if ('ink' in band) target.style.setProperty('--ink', band.ink);
    }
    target.setAttribute('aria-label', text);
    target.title = text;
    target.tabIndex = -1;
    target.replaceChildren();
    if (width >= 32 && height >= 18) target.append(html('span', '', data.name));
    if (width >= 76 && (outer || height >= 44)) target.append(html('strong', '', share ?? value));
    parts.push(target);
  }
  canvas.replaceChildren(...(parts.length > 0 ? parts : [html('p', 'empty', 'No positive values to draw here. The table shows zero and unavailable readings.')]));
}

/** A drill-down over the source regions or test-file cost of `of`, the suites as a sentence names them. */
export function evidencePane(read: () => EvidenceRows, of = 'the recorded suite') {
  let view: ReturnType<typeof evidenceElement> | undefined;
  const opened = () => (view ??= evidenceElement(read(), of));
  const tab: Tab = {
    id: 'evidence', label: 'Run evidence', facts: () => [], tables: () => [],
    element: () => {
      const current = opened();
      history.replaceState(null, '', '#' + current.folderAddress());
      return current.root;
    },
  };
  return {
    tab,
    showFolder(folder: string, measure: Measure): HTMLElement {
      opened().showFolder(folder, measure);
      return opened().root;
    },
  };
}

function evidenceElement(rows: EvidenceRows, of: string) {
  const root = html('section', 'evidence');
  const controls = html('div', 'evidence-controls');
  const label = html('label', '', 'Measure ');
  const picker = document.createElement('select');
  picker.setAttribute('aria-label', 'Measure');
  picker.add(new Option('Coverage', 'coverage'));
  picker.add(new Option('Test cost', 'cost'));
  label.append(picker);
  const folders = html('nav', 'evidence-path');
  folders.setAttribute('aria-label', 'Folder path');
  controls.append(label, folders);

  const note = html('p', 'evidence-note');
  const canvas = html('div', 'evidence-canvas');
  canvas.setAttribute('role', 'group');
  canvas.setAttribute('aria-label', 'Treemap');
  const key = legend();
  const data = html('div', 'evidence-data');
  root.append(controls, note, canvas, key, data);

  let measure: Measure = 'coverage';
  let folder = '';
  let groups: EvidenceGroup[] = [];
  let drawn: EvidenceTile[] = [];
  const draw = () => tiles(canvas, drawn, measure, open);
  const resize = new ResizeObserver(draw);
  resize.observe(canvas);

  function open(path: string) {
    location.hash = folderAddress(measure, path);
  }
  function showFolder(path: string, next: Measure) {
    folder = path;
    measure = next;
    picker.value = next;
    render();
  }
  function render() {
    const files = rows[measure].filter(({ path }) => folder === '' || path.startsWith(`${folder}/`));
    groups = evidenceChildren(files, folder);
    drawn = drawable(groups).map((group) => ({
      ...group,
      children: group.folder ? drawable(evidenceChildren(group.files, group.path)) : [],
    }));
    const segments = folder === '' ? [] : folder.split('/');
    folders.replaceChildren(button('Repository', () => open('')), ...segments.map((name, at) => button(name, () => open(segments.slice(0, at + 1).join('/')))));
    folders.lastElementChild!.setAttribute('aria-current', 'location');
    note.textContent = measure === 'coverage'
      ? `For ${of}, tile area shows recorded regions. Color shows the share entered by at least one test.`
      : `For ${of}, tile area shows summed test-file cost, including runner phases. Parallel files can add up to more than elapsed time.`;
    key.hidden = measure !== 'coverage';
    data.replaceChildren(groups.length === 0 ? html('p', 'empty', 'No recorded files in this folder.') : table(groups, measure));
    draw();
  }
  const setMeasure = (next: Measure) => {
    measure = next;
    picker.value = next;
    const previous = folder;
    while (folder !== '' && !rows[measure].some(({ path }) => path.startsWith(`${folder}/`))) {
      folder = folder.slice(0, Math.max(0, folder.lastIndexOf('/')));
    }
    render();
    history.replaceState(null, '', '#' + folderAddress(measure, folder));
    if (previous !== folder) {
      note.append(` This reading has no files in ${previous}. Showing ${folder || 'the repository'}.`);
    }
  };
  picker.addEventListener('change', () => setMeasure(picker.value === 'cost' ? 'cost' : 'coverage'));
  render();
  return { root, showFolder, folderAddress: () => folderAddress(measure, folder) };
}
