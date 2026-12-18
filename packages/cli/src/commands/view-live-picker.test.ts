// @vitest-environment jsdom
// compass: variance-authority.reach.crossings
import { afterEach, expect, it, vi } from 'vitest';
import { liveMapPicker } from './view-live-picker.js';

const result = { map: { current: true, areas: [], roles: [], packages: [] } };

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

it('applies saved and workspace starts, and keeps the last Map when a start fails', async () => {
  const request = vi.fn()
    .mockResolvedValueOnce(Response.json(result))
    .mockResolvedValueOnce(Response.json(result))
    .mockResolvedValueOnce(Response.json({ error: 'path is missing' }, { status: 400 }));
  vi.stubGlobal('fetch', request);
  const apply = vi.fn();
  const picker = liveMapPicker({ lenses: [{ name: 'Tools', path: 'tools/' }], workspace: true }, 'tools/', apply);
  document.body.append(picker);
  const lens = picker.querySelector('select')!;
  const path = picker.querySelector('input')!;
  const [show, workspace] = picker.querySelectorAll('button');
  const status = picker.querySelector('[role="status"]')!;

  expect(lens.value).toBe('tools/');
  lens.value = '';
  lens.dispatchEvent(new Event('change'));
  expect(request).not.toHaveBeenCalled();

  lens.value = 'tools/';
  lens.dispatchEvent(new Event('change'));
  picker.dispatchEvent(new SubmitEvent('submit', { cancelable: true }));
  expect(request).toHaveBeenCalledTimes(1);
  await vi.waitFor(() => expect(apply).toHaveBeenCalledWith(result));
  expect(request).toHaveBeenLastCalledWith('/map?from=tools%2F');

  workspace!.click();
  await vi.waitFor(() => expect(workspace!.getAttribute('aria-pressed')).toBe('true'));
  expect(request).toHaveBeenLastCalledWith('/map?workspace=1');
  expect(path.value).toBe('');

  path.value = 'missing/';
  path.dispatchEvent(new Event('input'));
  show!.click();
  await vi.waitFor(() => expect(status.textContent).toBe('path is missing'));
  expect(request).toHaveBeenLastCalledWith('/map?from=missing%2F');
  expect(apply).toHaveBeenCalledTimes(2);
  expect(show!.disabled).toBe(false);
});
