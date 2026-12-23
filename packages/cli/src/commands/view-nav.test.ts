// @vitest-environment jsdom
// compass: variance-authority.reach.crossings
import type { Panes, Tab } from '@variance-authority/report/map';
import { beforeEach, describe, expect, it } from 'vitest';
import { viewNavigation } from './view-nav.js';

const tab = (id: string, label: string): Tab => ({ id, label }) as Tab;
const RECORDED = [
  tab('overview', 'Overview'), tab('map', 'Map'), tab('evidence', 'Run evidence'), tab('tests', 'Tests'), tab('files', 'Test files'),
  tab('timeline', 'Timeline'), tab('history', 'History'), tab('modules', 'Modules'), tab('cases.attempts', 'cases.attempts'),
  tab('run-metadata', 'run.metadata'), tab('record', 'Record'),
];

let primary: HTMLElement;
let navigate: (tabs: readonly Tab[], id: string, timed?: boolean) => void;

beforeEach(() => {
  document.body.replaceChildren();
  primary = document.createElement('nav');
  const main = document.createElement('main');
  document.body.append(primary, main);
  const show = viewNavigation(main, primary);
  navigate = (tabs, id, timed = true) => show({ tabs } as unknown as Panes, id, timed);
});

const links = (root: ParentNode): string[] => [...root.querySelectorAll('a')].map((link) => `${link.textContent} ${link.getAttribute('href')}`);
const local = (): HTMLElement => document.querySelector('.view-navigation')!;
const current = (root: ParentNode): string | null | undefined => root.querySelector('[aria-current=page]')?.textContent;

describe('the navigation of a saved report', () => {
  it('names one destination per section and leaves out a section with nothing in it', () => {
    navigate(RECORDED, 'overview');
    expect(links(primary)).toEqual(['Overview #overview', 'Map #map', 'Tests #tests', 'History #history', 'Record #record']);
    expect(current(primary)).toBe('Overview');
    expect(local().hidden).toBe(true);

    navigate([tab('map', 'Map')], 'map');
    expect(links(primary)).toEqual(['Map #map']);
  });

  it('offers the views of the section a detail belongs to', () => {
    navigate(RECORDED, 'evidence-folder');
    expect(current(primary)).toBe('Map');
    expect(links(local())).toEqual(['Dependencies #map', 'Run evidence #evidence']);
    expect(current(local())).toBe('Run evidence');
  });

  it('offers the timeline only when the record places a file on it', () => {
    navigate(RECORDED, 'files', false);
    expect(links(local())).toEqual(['Distribution #tests', 'Files #files']);
    navigate(RECORDED, 'files', true);
    expect(links(local())).toContain('Timeline #timeline');
  });

  it('lists every other reading under Record and opens the one chosen', () => {
    navigate(RECORDED, 'module');
    const choose = local().querySelector('select')!;
    expect([...choose.options].map(({ text }) => text)).toEqual(['Source files', 'Attempts', 'Run metadata', 'Raw sections']);
    expect(choose.value).toBe('modules');

    choose.value = 'cases.attempts';
    choose.dispatchEvent(new Event('change'));
    expect(location.hash).toBe('#cases.attempts');
  });
});
