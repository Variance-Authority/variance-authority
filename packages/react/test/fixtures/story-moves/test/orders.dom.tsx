// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, expect, it } from 'vitest';
import { label, Orders } from '../src/orders.js';

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

function mounted() {
  const host = document.createElement('div');
  const root = createRoot(host);
  return (loading: boolean, error: string | null): string | null => {
    act(() => root.render(<Orders loading={loading} error={error} />));
    return host.textContent;
  };
}

it('shows the orders once they load', () => {
  const show = mounted();
  expect(show(true, null)).toBe('loading');
  expect(show(false, null)).toBe('orders');
});

it('shows the failure', () => {
  expect(mounted()(false, 'no network')).toBe('no network');
});

it('shows the orders in one list and the failure in another', () => {
  expect(mounted()(false, null)).toBe('orders');
  expect(mounted()(false, 'no network')).toBe('no network');
});

it('labels each', () => {
  expect([label(true, null), label(false, null)]).toEqual(['loading', 'orders']);
});
