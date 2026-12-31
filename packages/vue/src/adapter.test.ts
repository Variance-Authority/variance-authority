// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  KeepAlive,
  Suspense,
  Teleport,
  Transition,
  TransitionGroup,
  createApp,
  createSSRApp,
  createStaticVNode,
  defineAsyncComponent,
  defineComponent,
  h,
  markRaw,
  nextTick,
  ref,
  render,
  type Component,
  type Slots,
} from 'vue';
import { vueAdapter, type VuePlace } from './index.js';

afterEach(() => {
  document.body.innerHTML = '';
});

/** A component as the single-file compiler leaves one: `__name`, and in development `__file`. */
const sfc = (options: object): Component => options as Component;

const Card = sfc({
  __name: 'Card',
  setup: (_: object, { slots }: { slots: Slots }) => () => h('section', { title: 'card' }, slots['default']?.()),
});

function container(): HTMLElement {
  return document.body.appendChild(document.createElement('div'));
}

function mount(component: Component, into: Element | ShadowRoot = container()): object {
  return createApp(component).mount(into as Element);
}

const titled = (title: string): Element => document.querySelector(`[title="${title}"]`)!;

function read(element: Element, adapter = vueAdapter()) {
  const found = adapter.readers({}).provenanceOf(element);
  return found === undefined ? undefined : { owners: found.owners.map(({ name }) => name), by: found.createdBy };
}

describe('the components of an element', () => {
  it('tells the component that encloses it from the one that wrote it', () => {
    mount(sfc({ __name: 'App', setup: () => () => h(Card, null, { default: () => h('b', { title: 'slotted' }) }) }));

    expect(read(titled('card'))).toEqual({ owners: ['Card', 'App'], by: 'Card' });
    expect(read(titled('slotted'))).toEqual({ owners: ['Card', 'App'], by: 'App' });
  });

  it('says who placed each enclosing component', () => {
    const Inner = sfc({ __name: 'Inner', setup: () => () => h('i', { title: 'inner' }) });
    mount(sfc({ __name: 'App', setup: () => () => h(Card, null, { default: () => h(Inner) }) }));

    const owners = vueAdapter().readers({}).provenanceOf(titled('inner'))?.owners;
    expect(owners?.map(({ name, createdBy }) => [name, createdBy])).toEqual([
      ['Inner', 'App'],
      ['Card', 'App'],
      ['App', undefined],
    ]);
  });

  it.each([
    ['its declared name', { name: 'Declared', __name: 'File', render: () => h('i') }, 'Declared'],
    ['the name its compiler gave it', { __name: 'File', render: () => h('i') }, 'File'],
    ['the file it was compiled from', { __file: '/repo/src/Plain.vue', render: () => h('i') }, 'Plain'],
    ['the function it is', function Row() { return h('i'); }, 'Row'],
    ['Anonymous when nothing names it', { render: () => h('i') }, 'Anonymous'],
  ])('names a component by %s', (_, component, name) => {
    mount(component as Component);
    expect(read(document.querySelector('i')!)?.owners).toEqual([name]);
  });

  it('leaves out the components Vue itself renders', async () => {
    const Lazy = defineAsyncComponent(async () => defineComponent({ name: 'Lazy', render: () => h('i') }));
    mount(defineComponent({
      name: 'App',
      render: () => h(KeepAlive, null, { default: () => h(Lazy) }),
    }));
    mount(defineComponent({
      name: 'Fading',
      render: () => h(Transition, null, { default: () => h('u') }),
    }));
    await vi.waitFor(() => expect(document.querySelector('i')).not.toBeNull());

    const lazy = vueAdapter().readers({}).provenanceOf(document.querySelector('i')!);
    expect(lazy?.owners.map(({ name, createdBy }) => [name, createdBy])).toEqual([['Lazy', 'App'], ['App', undefined]]);
    expect(read(document.querySelector('u')!)).toEqual({ owners: ['Fading'], by: 'Fading' });
  });

  it('gives what Vue itself renders inside a slot to the component that wrote the slot', async () => {
    const Lazy = defineAsyncComponent(async () => defineComponent({ name: 'Lazy', render: () => h('i') }));
    mount(defineComponent({
      name: 'App',
      render: () => h(Card, null, {
        default: () => [h(Lazy), h(TransitionGroup, { tag: 'ul' }, { default: () => [h('li', { key: 1 })] })],
      }),
    }));
    await vi.waitFor(() => expect(document.querySelector('i')).not.toBeNull());

    const { provenanceOf } = vueAdapter().readers({});
    expect(provenanceOf(document.querySelector('ul')!)).toMatchObject({ createdBy: 'App', owners: [{ name: 'Card' }, { name: 'App' }] });
    expect(provenanceOf(document.querySelector('i')!)?.owners.map(({ name, createdBy }) => [name, createdBy]))
      .toEqual([['Lazy', 'App'], ['Card', 'App'], ['App', undefined]]);
  });

  it('gives markup Vue did not create to the element that holds it', () => {
    mount(sfc({ __name: 'Raw', setup: () => () => h('p', { innerHTML: '<em><b>raw</b></em>' }) }));
    expect(read(document.querySelector('b')!)).toEqual({ owners: ['Raw'], by: 'Raw' });
  });

  it('names every element of a run of static markup, with text between them', () => {
    const markup = '<em>one</em> and <b>two</b>';
    mount(sfc({ __name: 'Notice', setup: () => () => h('p', [createStaticVNode(markup, 3)]) }));
    expect(['em', 'b'].map((tag) => read(document.querySelector(tag)!)?.by)).toEqual(['Notice', 'Notice']);
  });

  it('reads an application inside a shadow root, and one rendered with no application', () => {
    const shadow = container().attachShadow({ mode: 'open' });
    mount(Card, shadow);
    expect(read(shadow.querySelector('section')!)?.owners).toEqual(['Card']);

    const bare = container();
    render(h(Card), bare);
    expect(read(bare.querySelector('section')!)?.owners).toEqual(['Card']);
  });

  it('answers nothing for an element outside every Vue application', () => {
    mount(Card);
    const beside = container();
    expect(read(beside)).toBeUndefined();
  });
});

describe('what a component was given', () => {
  const digest = (props: object, slot = 'a'): string => {
    const into = container();
    // Its props are not declared, and are kept off the element.
    render(h(sfc({ ...Card, inheritAttrs: false }), props, { default: () => slot }), into);
    return vueAdapter().readers({}).provenanceOf(into.firstElementChild!)!.owners[0]!.propsDigest;
  };

  it('moves with a prop, a class and a listener, and not with the slot content', () => {
    const held = digest({ size: 1, class: 'a' });
    expect(digest({ size: 1, class: 'a' }, 'b')).toBe(held);
    expect(digest({ size: 2, class: 'a' })).not.toBe(held);
    expect(digest({ size: 1, class: 'b' })).not.toBe(held);
    expect(digest({ size: 1, class: 'a', onOpen: function open() {} })).not.toBe(held);
  });

  it('moves with what is inside a value marked raw, and not with the page a held component is on', () => {
    expect(digest({ of: markRaw({ icon: 'star' }) })).not.toBe(digest({ of: markRaw({ icon: 'moon' }) }));

    const on = (name: string) => mount(defineComponent({ name, render: () => h('i') }));
    expect(digest({ on: on('Map') })).toBe(digest({ on: on('Map') }));
    expect(digest({ on: on('Map') })).not.toBe(digest({ on: on('List') }));
  });

  it('does not move with what is addressed to Vue', () => {
    const held = digest({ size: 1 });
    expect(digest({ size: 1, key: 'k', ref: () => {}, onVnodeMounted: () => {} })).toBe(held);
  });
});

describe('the file of a component', () => {
  it('is reported once for each component that carries one', () => {
    const at = (file: string, name: string) => sfc({ __name: name, __file: file, setup: () => () => h('i') });
    const Badge = at('/repo/src/Badge.vue', 'Badge');
    mount(sfc({
      __name: 'App',
      setup: () => () => [h(Badge), h(Badge), h(at('/repo/src/other/Badge.vue', 'Badge'))],
    }));

    const places: VuePlace[] = [];
    const { provenanceOf } = vueAdapter({ places }).readers({});
    for (const element of document.querySelectorAll('i')) provenanceOf(element);
    expect(places).toEqual([
      { name: 'Badge', file: '/repo/src/Badge.vue', line: 1 },
      { name: 'Badge', file: '/repo/src/other/Badge.vue', line: 1 },
    ]);
  });

  it('is not claimed from the bare file name a production build for devtools carries', () => {
    mount(sfc({ __name: 'Badge', __file: 'Badge.vue', setup: () => () => h('i') }));
    const places: VuePlace[] = [];
    vueAdapter({ places }).readers({}).provenanceOf(document.querySelector('i')!);
    expect(places).toEqual([]);
  });
});

describe('teleported content', () => {
  const modal = (title: string, more: () => unknown = () => null, props: object = {}) =>
    h(Teleport, { to: 'body', ...props }, [h(Card, null, { default: () => [h('b', { title }), more()] })]);
  const portals = (element: Element): string[] =>
    vueAdapter().readers({}).portalsOf(element)
      .map((found) => found.querySelector('b')!.title);

  it('belongs to the element that opened it, nested content included', () => {
    const opener = container();
    mount(sfc({ __name: 'App', setup: () => () => modal('outer', () => modal('inner')) }), opener);
    const beside = container();
    mount(Card, beside);

    expect(portals(opener)).toEqual(['outer', 'inner']);
    expect(portals(document.body)).toEqual(['outer', 'inner']);
    expect(portals(beside)).toEqual([]);
    expect(read(titled('outer'))).toEqual({ owners: ['Card', 'App'], by: 'App' });
  });

  it('is told apart between two elements of one application', () => {
    mount(sfc({
      __name: 'App',
      setup: () => () => [h('div', { title: 'left' }, [modal('l')]), h('div', { title: 'right' }, [modal('r')])],
    }));
    expect(portals(titled('left'))).toEqual(['l']);
    expect(portals(titled('right'))).toEqual(['r']);
  });

  it('is not listed where it was rendered in place', () => {
    const opener = container();
    mount(sfc({ __name: 'App', setup: () => () => modal('here', undefined, { disabled: true }) }), opener);
    expect(portals(opener)).toEqual([]);
  });
});

describe('waiting for content', () => {
  const request = { subjectId: 'page/app' };

  /** A component whose setup finishes when `open` is called. */
  function gate(name: string, inside: () => unknown = () => null) {
    let open!: () => void;
    const until = new Promise<void>((resolve) => (open = resolve));
    return {
      open,
      component: sfc({ __name: name, setup: async () => (await until, () => h('i', { title: name }, [inside() as never])) }),
    };
  }
  const waiting = (component: Component, fallback = 'loading') =>
    h(Suspense, null, { default: () => h(component), fallback: () => h('u', fallback) });

  it('names the boundary that is still waiting', async () => {
    const slow = gate('Slow');
    mount(sfc({ __name: 'Page', setup: () => () => h(Card, null, { default: () => waiting(slow.component) }) }));

    const settled = vueAdapter().settled(document.body, request);
    expect(settled).toMatchObject({ present: true, pending: true });
    expect(settled.refusal(0)).toContain('`page/app` was still waiting when it was read');
    expect(settled.refusal(0)).toContain('<Suspense> inside Card ← Page, written by Page');
  });

  it('is waiting for the content, and then for the boundary that content brings', async () => {
    const second = gate('Second');
    const first = gate('First', () => waiting(second.component));
    mount(sfc({ __name: 'Page', setup: () => () => waiting(first.component) }));

    const look = () => vueAdapter().settled(document.body, request);
    first.open();
    await vi.waitFor(() => expect(titled('First')).not.toBeNull());
    expect(look()).toMatchObject({ present: true, pending: true, final: false });
    second.open();
    await vi.waitFor(() => expect(look()).toMatchObject({ present: true, pending: false, final: false }));
    expect(titled('Second')).not.toBeNull();
  });

  it('is not held by a boundary beside the subject, and is by one it teleported', async () => {
    const slow = gate('Slow');
    mount(sfc({
      __name: 'Page',
      setup: () => () => [
        h('div', { title: 'opener' }, [h(Teleport, { to: 'body' }, [waiting(slow.component)])]),
        h('div', { title: 'beside' }),
      ],
    }));
    const pending = (title: string) => vueAdapter().settled(titled(title), request).pending;
    expect([pending('opener'), pending('beside')]).toEqual([true, false]);
  });

  it('is held by a boundary with no fallback, in a shadow root under the subject', () => {
    const slow = gate('Slow');
    const host = container();
    const beside = container();
    mount(sfc({ __name: 'Page', setup: () => () => h(Suspense, null, { default: () => h(slow.component) }) }),
      host.attachShadow({ mode: 'open' }));

    const pending = (root: Element) => vueAdapter().settled(root, request).pending;
    expect([pending(host), pending(beside)]).toEqual([true, false]);
  });

  it('holds a subject that is itself what a boundary shows while it waits', async () => {
    const slow = gate('Slow');
    const loading = () => h('section', [h('p', { title: 'loading' })]);
    mount(sfc({
      __name: 'Page',
      setup: () => () => h(Suspense, null, { default: () => h(slow.component), fallback: loading }),
    }));

    const settled = vueAdapter().settled(titled('loading'), request);
    expect(settled).toMatchObject({ present: true, pending: true });
    expect(settled.refusal(0)).toContain('<Suspense> inside Page, written by Page');

    slow.open();
    await vi.waitFor(() => expect(titled('Slow')).not.toBeNull());
    expect(vueAdapter().settled(titled('Slow'), request)).toMatchObject({ present: true, pending: false });
  });

  it('is held by a server-rendered boundary Vue has not finished hydrating', async () => {
    const slow = gate('Slow');
    const into = container();
    into.innerHTML = '<i title="Slow"><!----></i>';
    createSSRApp(sfc({ __name: 'Page', setup: () => () => waiting(slow.component) })).mount(into);

    const look = () => vueAdapter().settled(document.body, request);
    expect(look()).toMatchObject({ present: true, pending: true });
    slow.open();
    await vi.waitFor(() => expect(look()).toMatchObject({ present: true, pending: false }));
    expect(read(titled('Slow'))?.owners).toEqual(['Slow', 'Page']);
  });

  it('says what it found when nothing is waiting', async () => {
    mount(Card);
    const refusal = vueAdapter().settled(document.body, request).refusal(0);
    expect(refusal).toContain('`page/app` is declared as a loading-state capture');
    expect(refusal).toContain('it holds no Suspense boundary at all');
  });
});

describe('whether Vue is on the page', () => {
  const request = { subjectId: 'page/app' };

  it('is answered on, above and under the application, and the same way by both questions', async () => {
    const into = container();
    mount(Card, into);
    for (const element of [document.body, into, titled('card')]) {
      expect(await vueAdapter().mounted(element, request)).toEqual({ present: true, diagnostics: [] });
      expect(vueAdapter().settled(element, request).present).toBe(true);
    }
  });

  it('waits while a script is still arriving', async () => {
    const asked: string[] = [];
    const answer = await vueAdapter().mounted(document.body, {
      ...request,
      outstanding: async (of) => {
        asked.push(of);
        if (asked.length === 2) mount(Card);
        return true;
      },
    });
    expect(answer.present).toBe(true);
    expect(asked).toEqual(['script', 'script']);
  });

  it('is no once nothing is arriving, and once the application was unmounted', async () => {
    const into = container();
    render(h(Card), into);
    render(null, into);
    const answer = await vueAdapter().mounted(document.body, { ...request, outstanding: async () => false });
    expect(answer).toMatchObject({ present: false, diagnostics: [{ code: 'vue-root-absent' }] });
    expect(vueAdapter().settled(document.body, request)).toMatchObject({ present: false, pending: false });
  });

  it('finds the application from content teleported out of it', async () => {
    mount(sfc({ __name: 'App', setup: () => () => h(Teleport, { to: 'body' }, [h('b', { title: 'out' })]) }));
    expect((await vueAdapter().mounted(titled('out'), request)).present).toBe(true);
    expect(read(titled('out'))?.owners).toEqual(['App']);
  });
});

it('reads the page as it is at each capture', async () => {
  const open = ref(false);
  mount(sfc({ __name: 'App', setup: () => () => (open.value ? h(Card) : h('p')) }));
  const adapter = vueAdapter();
  expect(read(document.querySelector('p')!, adapter)?.owners).toEqual(['App']);
  open.value = true;
  await nextTick();
  expect(read(titled('card'), adapter)?.owners).toEqual(['Card', 'App']);
});
