import { describe, expect, it } from 'vitest';
import { attemptJourney } from './attempt-journey.js';
import { contextWithJar } from './context-with-jar.fixture.js';

const cookie = (value: string) => async () => ({ journey: value, cookies: [{ name: 'journey', value, url: 'http://shop.test' }] });
const attempt = (lose = () => {}) => attemptJourney(cookie('j1'), lose);

describe('an attempt\'s journey on a socket', () => {
  // No request is announced for a socket, and its handshake says nothing of its cookies.
  it.each([
    ['opened during it', ['during'], 1],
    ['opened during it by a page that is new', ['during on a new page'], 1],
    ['opened before it and not known to be through', ['before'], 1],
    ['through before it', ['before', 'framereceived'], 0],
    ['closed before it', ['before', 'close'], 0],
    // It may have left during the read and be heard only now.
    ['heard after it', ['after'], 1],
    ['opened to another host', ['elsewhere'], 0],
  ])('loses the attempt over a read of its cookies where a socket was %s: %j', async (_, when, times) => {
    const { context, call, socket } = contextWithJar();
    let lost = 0;
    const journey = attempt(() => void (lost = 1));
    await journey.carry(context);
    if (when.includes('before')) socket('ws://shop.test/live')(when[1] ?? '');
    const read = call('storageState');
    if (when.includes('during')) socket('ws://shop.test/live');
    if (when.includes('during on a new page')) socket('ws://shop.test/live', 'a new page');
    if (when.includes('elsewhere')) socket('ws://chat.test/live');
    read();
    await new Promise((resolve) => setImmediate(resolve));
    if (when.includes('after')) socket('ws://shop.test/live');
    expect(lost).toBe(times);
  });

  it.each([
    ['nothing follows it', undefined, 1],
    ['another journey does', cookie('j2'), 0],
  ])('loses the attempt over a socket still opening as it ends where %s', async (_, next, times) => {
    const { context, socket, sockets, opened } = contextWithJar();
    let lost = 0;
    const journey = attempt(() => void (lost = 1));
    await journey.carry(context);
    socket('ws://shop.test/live');
    await journey.end(next);
    expect({ lost, sockets: sockets.size, opened: opened.size }).toEqual({ lost: times, sockets: 0, opened: 0 });
  });
});
