// compass: variance-authority.reach.crossings
import { html, type Panes } from '@variance-authority/report/map';

type Destination = 'overview' | 'map' | 'tests' | 'history' | 'record';

const SECTIONS: readonly (readonly [Destination, string])[] = [
  ['overview', 'Overview'], ['map', 'Map'], ['tests', 'Tests'], ['history', 'History'], ['record', 'Record'],
];

const MAP_VIEWS = ['map', 'evidence'];
const TEST_VIEWS = ['tests', 'files', 'cases', 'timeline'];
const DETAIL_PARENT: Readonly<Record<string, string>> = {
  area: 'map', package: 'map', folder: 'map', 'evidence-folder': 'evidence',
  tier: 'tests', test: 'files', case: 'cases', 'case-region': 'cases',
  module: 'modules', region: 'regions', 'before-case': 'before', 'before-case-region': 'before', section: 'record',
};
const LABELS: Readonly<Record<string, string>> = {
  map: 'Dependencies', tests: 'Distribution', files: 'Files', modules: 'Source files',
  record: 'Raw sections', 'cases.attempts': 'Attempts', 'cases.readings': 'Line readings',
};

function link(id: string, label: string, current: boolean): HTMLAnchorElement {
  const item = html('a', '', label) as HTMLAnchorElement;
  item.href = `#${id}`;
  if (current) item.setAttribute('aria-current', 'page');
  return item;
}

function sectionOf(id: string): Destination {
  if (MAP_VIEWS.includes(id)) return 'map';
  if (TEST_VIEWS.includes(id)) return 'tests';
  if (id === 'overview' || id === 'history') return id;
  return 'record';
}

/** Keep all record addresses routable and show only a reading's own controls nearby. */
export function viewNavigation(main: HTMLElement, primary: HTMLElement): (panes: Panes, id: string, timed: boolean) => void {
  const local = html('div', 'view-navigation');
  main.before(local);
  return (panes, id, timed) => {
    const above = DETAIL_PARENT[id] ?? id;
    // A page over every suite lists no files, and what opens one there is Run evidence.
    const parent = (id === 'module' || id === 'test') && !panes.tabs.some(({ id: tab }) => tab === above) ? 'evidence' : above;
    const section = sectionOf(parent);
    const tabs = panes.tabs;
    primary.replaceChildren(...SECTIONS.flatMap(([key, text]) => {
      const first = tabs.find(({ id: tab }) => sectionOf(tab) === key);
      const target = tabs.some(({ id: tab }) => tab === key) ? key : first?.id;
      return target === undefined ? [] : [link(target, text, key === section)];
    }));
    const same = tabs.filter(({ id: tab }) => sectionOf(tab) === section && (tab !== 'timeline' || timed));
    local.replaceChildren();
    local.hidden = same.length < 2;
    if (local.hidden) return;
    if (section === 'record') {
      const label = html('label', '', 'Inspect ');
      const choose = document.createElement('select');
      for (const { id: tab, label: text } of same) choose.add(new Option(LABELS[tab] ?? readable(text), tab));
      choose.value = same.some(({ id: tab }) => tab === parent) ? parent : 'record';
      choose.addEventListener('change', () => { location.hash = choose.value; });
      label.append(choose);
      local.append(label);
    } else {
      const choices = html('nav', 'view-choices');
      choices.setAttribute('aria-label', section === 'map' ? 'Map view' : 'Test view');
      for (const { id: tab, label: text } of same) choices.append(link(tab, LABELS[tab] ?? text, tab === parent));
      local.append(choices);
    }
  };
}

function readable(label: string): string {
  const words = label.replaceAll('.', ' ');
  return words[0]!.toUpperCase() + words.slice(1);
}

export const VIEW_NAV_STYLE = `
.view-navigation{max-width:96rem;margin:0 auto;padding:1rem 1.25rem 0}
.view-navigation select{font:inherit;background:var(--panel);color:var(--ivory);border:1px solid var(--hairline);border-radius:4px;padding:.3rem .5rem}
.view-choices{display:inline-flex;max-width:100%;overflow:auto;gap:.2rem;padding:.2rem;border:1px solid var(--hairline);border-radius:5px}
.view-choices a{white-space:nowrap;padding:.25rem .55rem;border-radius:4px;color:var(--quiet)}
.view-choices a[aria-current=page]{background:var(--panel);color:var(--ivory)}
`;
