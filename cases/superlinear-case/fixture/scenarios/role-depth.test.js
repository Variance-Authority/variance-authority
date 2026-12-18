import { expect, test } from 'vitest';
import jsdom from '../pinned/jsdom.mjs';
import { getByRole } from '../pinned/dom.mjs';
const { JSDOM } = jsdom;
// A button at each of n levels of nesting, parsed from one string, asked for a role none has, so the error lists the roles of every element.
for (const n of [10, 20, 40, 80]) {
  test(`n ${n}`, () => {
    const document = new JSDOM('<div id=r>' + '<div><button>b</button>'.repeat(n) + '</div>'.repeat(n) + '</div>').window.document;
    expect(() => getByRole(document.body, 'dialog')).toThrow(/dialog/);
  });
}
