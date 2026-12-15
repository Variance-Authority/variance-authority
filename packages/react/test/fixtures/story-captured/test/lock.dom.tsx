// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, expect, it } from 'vitest';
import { Lock } from '../src/lock.js';

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

function rendered(returnFocus: boolean): string | null {
  const host = document.createElement('div');
  act(() => createRoot(host).render(<Lock returnFocus={returnFocus} />));
  return host.textContent;
}

it('returns focus to the trigger', () => {
  expect(rendered(true)).toBe('trigger');
});

it('keeps focus where it is', () => {
  expect(rendered(false)).toBe('kept');
});
