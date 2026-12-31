// @vitest-environment jsdom

import { afterEach, describe, expect, it } from 'vitest';
import { acquire, type Acquired, type AcquireRequest } from './page-agent.js';

afterEach(() => document.body.replaceChildren());

async function acquired(request: Partial<AcquireRequest> = {}): Promise<Acquired> {
  document.body.innerHTML = '<button id="pay">Pay</button>';
  const raw = await acquire(document.querySelector('#pay')!, {
    subject: { id: 'cart', kind: 'route' },
    engine: 'chromium@0',
    ...request,
  });
  return JSON.parse(raw) as Acquired;
}

describe('a page no framework is found on', () => {
  it('is read as a document and a capture, and is not refused', async () => {
    const { settled, document: read, capture } = await acquired();

    expect(settled).toEqual({ present: false });
    expect(read.html).toContain('Pay');
    expect(capture.subject.id).toBe('cart');
  });

  it('says why it is not the loading state it was declared to be', async () => {
    const { settled } = await acquired({ loading: true, suspense: { timeoutMs: 0 } });

    expect(settled.refusal).toMatch(/`cart` is declared as a loading-state capture/);
  });
});
