import { expect, test } from 'vitest';
import jsdom from '../pinned/jsdom.mjs';
const { JSDOM } = jsdom;
// Append n spans and read childNodes.length after each.
for (const n of [10, 20, 40, 80]) {
  test(`n ${n}`, () => {
    const document = new JSDOM('<div id=r></div>').window.document;
    const root = document.getElementById('r');
    let seen = 0;
    for (let at = 0; at < n; at += 1) { root.append(document.createElement('span')); seen = root.childNodes.length; }
    expect(seen).toBe(n);
  });
}
