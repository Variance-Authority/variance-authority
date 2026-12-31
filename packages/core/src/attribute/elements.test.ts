import { describe, expect, it } from 'vitest';
import type { SemanticNode } from '../format/snapshot.js';
import type { ComponentBands } from './component-hash.js';
import { withElements } from './elements.js';

/**
 * Which elements a component gained or lost, read from the two trees.
 *
 * An element that was wrapped, moved to another parent or reworded is still on
 * the page, whatever the pairing made of it, so it is named as neither.
 */

function node(tag: string, over: Partial<SemanticNode> = {}, component = 'Profile'): SemanticNode {
  return {
    path: '0',
    tag,
    attributes: {},
    style: {},
    rect: null,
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

  it('names neither side of an element that was reworded', () => {
    const counter = (count: number) =>
      node('a', { role: 'link', name: `Cart ${count}`, children: [node('span', { children: [text(`${count}`)] })] });
    const before = page(heading('Your profile'), counter(1), node('p', { children: [text('Saved')] }));
    const after = page(heading('My profile'), counter(2), node('p', { children: [text('Stored')] }));

    expect(elementsOf(before, after)).toBeUndefined();
  });

  it('names what was removed from inside an element that was reworded', () => {
    const form = (name: string, ...children: SemanticNode[]) => node('form', { role: 'form', name, children });

    expect(elementsOf(page(form('Details', heading('Address'))), page(form('Your details')))).toEqual([
      { presence: 'removed', kind: 'heading', label: 'Address' },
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

  it('names only what arrived where an element beside it was reworded', () => {
    const banner = node('p', { children: [text('New here?')] });

    expect(elementsOf(page(heading('Your profile')), page(banner, heading('My profile')))).toEqual([
      { presence: 'added', kind: 'p', label: 'New here?' },
    ]);
  });

  it('names every side where more elements left than arrived', () => {
    expect(elementsOf(page(heading('A'), heading('B')), page(heading('C')))).toEqual([
      { presence: 'removed', kind: 'heading', label: 'A' },
      { presence: 'removed', kind: 'heading', label: 'B' },
      { presence: 'added', kind: 'heading', label: 'C' },
    ]);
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

  it('leaves out what an ignore rule covers', () => {
    expect(elementsOf(page(), page(heading('Now 10:42', { ignoredBy: ['clock'] })))).toBeUndefined();
  });

  it('leaves a component that gained and lost nothing as it was', () => {
    const entries = moved('Profile');

    expect(withElements(entries, page(heading('A')), page(heading('A')))).toEqual(entries);
  });
});
