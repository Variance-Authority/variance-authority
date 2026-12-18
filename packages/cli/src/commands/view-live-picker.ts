// compass: variance-authority.reach.crossings
import type { ViewLens } from '../config-view.js';
import { html } from '@variance-authority/report/map';
import type { MapSelection } from './view-read.js';

export interface LiveMapControls {
  readonly lenses: readonly ViewLens[];
  readonly workspace?: 'available' | 'selected';
}

/** The start controls in a live Map and the result they ask the session for. */
export function liveMapPicker({ lenses, workspace }: LiveMapControls, from: string, apply: (next: MapSelection) => void): HTMLElement {
  const form = document.createElement('form');
  form.className = 'map-start';
  const label = html('label', '', 'Start from');
  const path = document.createElement('input');
  path.type = 'search';
  path.className = 'vfilter';
  path.placeholder = 'Whole checkout';
  path.value = workspace === 'selected' ? '' : from;
  label.append(path);

  const lens = document.createElement('select');
  lens.setAttribute('aria-label', 'Map lens');
  lens.append(new Option('Saved lenses', ''), ...lenses.map(({ name, path }) => new Option(name, path)));
  if (workspace !== 'selected' && lenses.some(({ path }) => path === from)) lens.value = from;
  lens.addEventListener('change', () => {
    if (lens.value === '') return;
    path.value = lens.value;
    form.requestSubmit();
  });

  path.addEventListener('input', () => { lens.value = ''; });

  const submit = document.createElement('button');
  submit.type = 'submit';
  submit.textContent = 'Show Map';
  const workspaceButton = document.createElement('button');
  workspaceButton.type = 'submit';
  workspaceButton.textContent = 'Workspace';
  workspaceButton.setAttribute('aria-pressed', String(workspace === 'selected'));
  const status = html('p', '', '');
  status.setAttribute('role', 'status');
  form.append(label, submit, ...(workspace === undefined ? [] : [workspaceButton]), ...(lenses.length === 0 ? [] : [lens]), status);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (submit.disabled) return;
    const from = lens.value || path.value.trim();
    const workspaceStart = event.submitter === workspaceButton;
    const query = new URLSearchParams(workspaceStart ? { workspace: '1' } : { from });
    submit.disabled = true;
    workspaceButton.disabled = true;
    path.disabled = true;
    lens.disabled = true;
    status.textContent = 'Loading Map…';
    void (async () => {
      try {
        const response = await fetch(`/map?${query}`);
        const result = await response.json() as MapSelection | { readonly error: string };
        if ('error' in result) throw new Error(result.error);
        apply(result);
        if (workspaceStart) path.value = '';
        lens.value = !workspaceStart && lenses.some(({ path }) => path === from) ? from : '';
        workspaceButton.setAttribute('aria-pressed', String(workspaceStart));
        status.textContent = '';
      } catch (error) {
        status.textContent = error instanceof Error ? error.message : 'The Map could not be read.';
      } finally {
        submit.disabled = false;
        workspaceButton.disabled = false;
        path.disabled = false;
        lens.disabled = false;
      }
    })();
  });
  return form;
}

export const LIVE_MAP_STYLE = `
.map-start{display:flex;align-items:end;gap:.6rem;flex-wrap:wrap;max-width:96rem;padding:1rem 1.25rem 0;margin:auto}
.map-start label{display:grid;gap:.3rem;flex:0 1 32rem;min-width:12rem;font-size:12px}
.map-start input.vfilter{max-width:none;margin:0}
.map-start button,.map-start select{font:inherit;font-size:13px;border:1px solid var(--hairline);border-radius:5px;background:var(--panel);color:var(--ivory);padding:.43rem .6rem}
.map-start button[aria-pressed=true]{border-color:var(--orange)}
.map-start button:disabled,.map-start select:disabled{opacity:.6}
.map-start p{font-size:13px;margin:0;flex-basis:100%}
.map-start p:empty{display:none}
`;
