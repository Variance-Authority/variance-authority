import { describe, expect, it } from 'vitest';
import type { SemanticNode } from '../format/snapshot.js';
import { capture, node as raw } from '../rules/normalize/fixture.js';
import { normalize } from '../rules/normalize/index.js';
import { hashComponents, movedBandsBetween, type ComponentBands } from './component-hash.js';
import { withElements } from './elements.js';

/**
 * Which elements a component gained or lost, read from the two trees.
 *
 * An element that was wrapped or moved to another parent is still on the page,
 * whatever the pairing made of it, so it is named as neither. One whose words
 * changed is named on both sides: a heading replaced by another reads the same.
 */

function node(tag: string, over: Partial<SemanticNode> = {}, component = 'Profile'): SemanticNode {
  return {
    path: '0',
    tag,
    attributes: {},
    style: {},
    children: [],
    provenance: { owners: [{ name: component, propsDigest: 'v1:a' }], createdBy: component },
    ...over,
  };
}

const text = (words: string): SemanticNode => node('#text', { text: words });
const page = (...children: SemanticNode[]): SemanticNode => node('main', { role: 'main', children });
const heading = (name: string, over: Partial<SemanticNode> = {}): SemanticNode =>
  node('h1', { role: 'heading', name, children: [text(name)], ...over });
const moved = (...components: string[]): ComponentBands[] =>
  components.map((component) => ({ component, bands: ['geometry'], cause: true }));

const elementsOf = (before: SemanticNode, after: SemanticNode, component = 'Profile') =>
  withElements(moved('Profile', 'Button'), before, after).find((entry) => entry.component === component)?.elements;

describe('the elements a component gained or lost', () => {
  it('names one by its role and accessible name', () => {
    expect(elementsOf(page(heading('Your profile')), page())).toEqual([
      { presence: 'removed', kind: 'heading', label: 'Your profile' },
    ]);
  });

  it('names one with no role by its tag and its own text', () => {
    expect(elementsOf(page(), page(node('p', { children: [text('Saved  just\nnow')] })))).toEqual([
      { presence: 'added', kind: 'p', label: 'Saved just now' },
    ]);
  });

  it('names one whose role says only that it has none by its tag', () => {
    expect(elementsOf(page(), page(node('div', { role: 'generic', children: [text('Saved')] })))).toEqual([
      { presence: 'added', kind: 'div', label: 'Saved' },
    ]);
  });

  it('names neither side of an element that was wrapped', () => {
    const wrapped = page(node('div', { children: [heading('Your profile')] }));

    expect(elementsOf(page(heading('Your profile')), wrapped)).toBeUndefined();
  });

  it.each([
    ['an image', node('img', { role: 'img', name: 'Logo' })],
    ['a labelled field', node('input', { role: 'textbox', name: 'Email' })],
    ['a button that holds an icon and a text', node('button', { role: 'button', name: 'Save', children: [node('svg'), text('Save')] })],
    ['a box of text', node('div', { children: [text('Saved')] })],
  ])('names neither side of %s that was wrapped or unwrapped', (_, element) => {
    const help = node('a', { role: 'link', name: 'Help' });
    const bare = page(element, help);
    const wrapped = page(node('div', { children: [element] }), help);

    expect(elementsOf(bare, wrapped)).toBeUndefined();
    expect(elementsOf(wrapped, bare)).toBeUndefined();
  });

  it('names neither side of an element another component draws now', () => {
    const by = (component: string) => page(node('a', { role: 'link', name: 'Help' }, component));

    expect(elementsOf(by('Profile'), by('Button'))).toBeUndefined();
    expect(elementsOf(by('Profile'), by('Button'), 'Button')).toBeUndefined();
  });

  it('names both sides of an element whose words changed, and nothing it still holds', () => {
    const cart = (count: number) =>
      node('a', { role: 'link', name: `Cart ${count}`, children: [node('img', { role: 'img', name: 'Cart' })] });

    expect(elementsOf(page(heading('Your profile'), cart(1)), page(heading('Delete account'), cart(2)))).toEqual([
      { presence: 'removed', kind: 'heading', label: 'Your profile' },
      { presence: 'removed', kind: 'link', label: 'Cart 1' },
      { presence: 'added', kind: 'heading', label: 'Delete account' },
      { presence: 'added', kind: 'link', label: 'Cart 2' },
    ]);
  });

  it('names what left an element that was renamed and kept the rest', () => {
    const form = (name: string, ...children: SemanticNode[]) => node('form', { role: 'form', name, children });
    const email = node('input', { role: 'textbox', name: 'Email' });

    expect(elementsOf(page(form('Details', heading('Address'), email)), page(form('Your details', email)))).toEqual([
      { presence: 'removed', kind: 'form', label: 'Details' },
      { presence: 'removed', kind: 'heading', label: 'Address' },
      { presence: 'added', kind: 'form', label: 'Your details' },
    ]);
  });

  it('names both sides where an element was replaced by one of another kind', () => {
    const drawn = node('div', { children: [text('Welcome')] });

    expect(elementsOf(page(heading('Your profile')), page(drawn))).toEqual([
      { presence: 'removed', kind: 'heading', label: 'Your profile' },
      { presence: 'added', kind: 'div', label: 'Welcome' },
    ]);
  });

  it('names both sides where one left and another of its kind arrived past a sibling that stayed', () => {
    const help = node('a', { role: 'link', name: 'Help' });

    expect(elementsOf(page(heading('Your profile'), help), page(help, heading('Danger zone')))).toEqual([
      { presence: 'removed', kind: 'heading', label: 'Your profile' },
      { presence: 'added', kind: 'heading', label: 'Danger zone' },
    ]);
  });

  // A paragraph and a list item have a role and no accessible name, so the
  // pairing knows them by tag and pairs what is left in order.
  const paragraph = (words: string) => node('p', { role: 'paragraph', children: [text(words)] });
  const item = (words: string, ...children: SemanticNode[]) =>
    node('li', { role: 'listitem', children: [text(words), ...children] });

  it('names the paragraph that left beside one whose words changed', () => {
    const before = page(paragraph('Payment failed'), heading('Card'), paragraph('Updated 1 May'));

    expect(elementsOf(before, page(heading('Card'), paragraph('Updated 2 May')))).toEqual([
      { presence: 'removed', kind: 'paragraph', label: 'Payment failed' },
      { presence: 'removed', kind: 'paragraph', label: 'Updated 1 May' },
      { presence: 'added', kind: 'paragraph', label: 'Updated 2 May' },
    ]);
  });

  it('names a paragraph that left and one that arrived elsewhere', () => {
    const before = page(paragraph('One'), heading('Card'), paragraph('Two'));

    expect(elementsOf(before, page(paragraph('New'), paragraph('One'), heading('Card')))).toEqual([
      { presence: 'removed', kind: 'paragraph', label: 'Two' },
      { presence: 'added', kind: 'paragraph', label: 'New' },
    ]);
  });

  it('names what another component drew in the item that left, and nothing in the one that stayed', () => {
    const edit = () => node('button', { role: 'button', name: 'Edit' }, 'Button');
    const before = page(item('A', edit()), item('B', edit()));

    expect(elementsOf(before, page(item('B', edit())))).toEqual([
      { presence: 'removed', kind: 'listitem', label: 'A' },
    ]);
    expect(elementsOf(before, page(item('B', edit())), 'Button')).toEqual([
      { presence: 'removed', kind: 'button', label: 'Edit' },
    ]);
  });

  it('names a paragraph that lost its text', () => {
    expect(elementsOf(page(node('p', { children: [text('Saved')] })), page(node('p')))).toEqual([
      { presence: 'removed', kind: 'p', label: 'Saved' },
    ]);
  });

  it('names a field with no name by its placeholder', () => {
    const field = node('input', { attributes: { placeholder: 'Email' } });

    expect(elementsOf(page(field), page())).toEqual([{ presence: 'removed', kind: 'input', label: 'Email' }]);
  });

  it('names neither side of an element that moved to another parent', () => {
    const nav = (...children: SemanticNode[]) => node('nav', { role: 'navigation', name: 'Main', children });
    const aside = (...children: SemanticNode[]) => node('aside', { role: 'complementary', name: 'Side', children });

    expect(
      elementsOf(page(nav(heading('Help')), aside()), page(nav(), aside(heading('Help')))),
    ).toBeUndefined();
  });

  it('names one of two equal elements when one of them is left', () => {
    const wrapped = page(node('div', { children: [heading('Help')] }));

    expect(elementsOf(page(heading('Help'), heading('Help')), wrapped)).toEqual([
      { presence: 'removed', kind: 'heading', label: 'Help' },
    ]);
  });

  it('names the outermost of a component, and what another component drew inside it under that one', () => {
    const save = node('button', { role: 'button', name: 'Save' }, 'Button');
    const form = node('form', { role: 'form', name: 'Details', children: [heading('Details'), save] });

    expect(elementsOf(page(form), page())).toEqual([{ presence: 'removed', kind: 'form', label: 'Details' }]);
    expect(elementsOf(page(form), page(), 'Button')).toEqual([
      { presence: 'removed', kind: 'button', label: 'Save' },
    ]);
  });

  it('names what an unnamed wrapper holds, and not the wrapper', () => {
    const list = node('ul', { role: 'list', children: [node('li', { role: 'listitem', children: [text('One')] })] });

    expect(elementsOf(page(), page(node('div', { children: [list] })))).toEqual([
      { presence: 'added', kind: 'listitem', label: 'One' },
    ]);
  });

  it('names an unnamed element that has a role and holds nothing nameable', () => {
    expect(elementsOf(page(), page(node('hr', { role: 'separator' })))).toEqual([
      { presence: 'added', kind: 'separator' },
    ]);
  });

  it('never prints a digest where the snapshot kept one in place of the text', () => {
    const redacted = node('p', { children: [text('v1:0a1b')] });

    expect(elementsOf(page(redacted), page())).toBeUndefined();
  });

  it.each(['style', 'script'])('names no <%s>, labelled or not', (tag) => {
    const sheet = (css: string, over: Partial<SemanticNode> = {}) => node(tag, { children: [text(css)], ...over });
    const before = page(sheet('body { margin: 0; }'), sheet('p { margin: 0; }', { attributes: { title: 'Dark' } }));

    expect(elementsOf(before, page(sheet('body { margin: 8px; }'), node('p', { children: [text('Saved')] })))).toEqual([
      { presence: 'added', kind: 'p', label: 'Saved' },
    ]);
  });

  it('keeps the band a stylesheet edit moved, and names no element for it', () => {
    const themed = (css: string) =>
      normalize(
        capture({
          root: raw({
            owners: [{ name: 'Theme' }],
            children: [raw({ tag: 'style', owners: [{ name: 'Theme' }], children: [raw({ tag: '#text', text: css, owners: [{ name: 'Theme' }] })] })],
          }),
        }),
      );
    const [before, after] = [themed('body { margin: 0; }'), themed('body { margin: 8px; }')];

    expect(
      withElements(movedBandsBetween(hashComponents(before), hashComponents(after)), before.root, after.root),
    ).toEqual([{ component: 'Theme', bands: ['content'], cause: true }]);
  });

  it('leaves out what an ignore rule covers', () => {
    expect(elementsOf(page(), page(heading('Now 10:42', { ignoredBy: ['clock'] })))).toBeUndefined();
  });

  it('names neither side of an element that an ignore rule covers on one page only', () => {
    const help = node('a', { role: 'link', name: 'Help' });
    const covered = heading('Your profile', { ignoredBy: ['clock'] });
    const lost = [{ presence: 'removed', kind: 'link', label: 'Help' }];

    expect(elementsOf(page(heading('Your profile'), help), page(covered))).toEqual(lost);
    expect(elementsOf(page(covered, help), page(heading('Your profile')))).toEqual(lost);
  });

  it('names the visible one of two equal elements when only the ignored one stayed', () => {
    const covered = heading('Total', { ignoredBy: ['clock'] });

    expect(elementsOf(page(heading('Total'), covered), page(covered))).toEqual([
      { presence: 'removed', kind: 'heading', label: 'Total' },
    ]);
  });

  it('names the one of two equal elements that its own component lost', () => {
    const title = (component: string) => node('h2', { role: 'heading', name: 'Title' }, component);
    const [before, after] = [page(title('Profile'), title('Button')), page(title('Button'))];

    expect(elementsOf(before, after)).toEqual([{ presence: 'removed', kind: 'heading', label: 'Title' }]);
    expect(elementsOf(before, after, 'Button')).toBeUndefined();
  });

  it('compares nothing where no component changed', () => {
    expect(withElements([], page(heading('A')), page())).toEqual([]);
  });

  it('leaves a component that gained and lost nothing as it was', () => {
    const entries = moved('Profile');

    expect(withElements(entries, page(heading('A')), page(heading('A')))).toEqual(entries);
  });
});
