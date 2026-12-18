import { expect, test } from 'vitest';
import jsdom from '../pinned/jsdom.mjs';
import { getByRole } from '../pinned/dom.mjs';
const { JSDOM } = jsdom;
// n rows of a span and a button, asked for a role none has: the error lists the roles of every element.
for (const n of [10, 20, 40, 80]) {
  test(`n ${n}`, () => {
    const document = new JSDOM('<div id=r>' + '<div><span>a</span><button>b</button></div>'.repeat(n) + '</div>').window.document;
    expect(() => getByRole(document.body, 'dialog')).toThrow(/dialog/);
  });
}
