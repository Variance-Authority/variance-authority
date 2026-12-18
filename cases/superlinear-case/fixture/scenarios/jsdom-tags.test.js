import { expect, test } from 'vitest';
import jsdom from '../pinned/jsdom.mjs';
const { JSDOM } = jsdom;
// Append n paragraphs and read how many a live getElementsByTagName list holds after each.
for (const n of [10, 20, 40, 80]) {
  test(`n ${n}`, () => {
    const document = new JSDOM('<div id=r></div>').window.document;
    const root = document.getElementById('r');
    const list = root.getElementsByTagName('p');
    let seen = 0;
    for (let at = 0; at < n; at += 1) { root.append(document.createElement('p')); seen = list.length; }
    expect(seen).toBe(n);
  });
}
