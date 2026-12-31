// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { angularAdapter } from './index.js';
import type { DeferBlock } from './runtime.js';

/**
 * Angular's debug functions over views written by hand. The compiled application
 * in `cases/angular-case` is where the real ones are read; here is what a page
 * can hold that an application does not produce on demand.
 */

const request = { subjectId: 'route:home' };

class Shop {
  static readonly ɵcmp = { debugInfo: { className: 'Shop', filePath: 'src/shop.ts', lineNumber: 4 } };
}
/** As a bundler leaves it: another name on the class, the declared one in the debug record. */
class _Card {
  static readonly ɵcmp = { debugInfo: { className: 'Card', filePath: 'src/card.ts', lineNumber: 9 } };
  constructor(readonly heading: unknown) {}
}
class Unrecorded {
  static readonly ɵcmp = {};
}

type FakeView = unknown[];
/** The application every view belongs to unless it names another. */
const APPLICATION = { changeDetectionScheduler: {} };
/** A view: what it hangs from, the component it renders and the component whose template it was written in. */
function view({
  host = null,
  parent = null,
  component,
  application = APPLICATION,
}: { host?: unknown; parent?: unknown; component?: object; application?: object } = {}): FakeView {
  const slots: FakeView = [];
  slots[0] = host;
  slots[3] = parent;
  slots[8] = component;
  slots[10] = application;
  slots[15] = slots;
  return slots;
}

const components = new Map<Element, object>();
let blocks: DeferBlock[] = [];

function rendered(selector: string, lView: FakeView, component?: object): Element {
  const element = document.querySelector(selector)!;
  Object.assign(element, { __ngContext__: { lView } });
  if (component !== undefined) components.set(element, component);
  return element;
}

function publish(extra: Record<string, unknown> = {}): void {
  Object.assign(globalThis, {
    ng: {
      getComponent: (element: Element) => components.get(element) ?? null,
      getOwningComponent: () => null,
      getDirectiveMetadata: () => ({ inputs: { title: 'heading' } }),
      isSignal: (value: unknown) => typeof value === 'function',
      ɵgetControlFlowBlocks: () => blocks,
      ...extra,
    },
  });
}

beforeEach(() => {
  components.clear();
  blocks = [];
  document.body.innerHTML = '';
});
afterEach(() => {
  delete (globalThis as { ng?: unknown }).ng;
});

/** A shop holding one card, rendered in a page with a paragraph Angular did not write. */
function shop(heading: unknown = 'Lamp') {
  document.body.innerHTML =
    '<app-shop ng-version="22.0.0"><app-card><b><i></i></b><!--container--></app-card></app-shop><p></p><div id="overlays"></div>';
  const page = new Shop();
  const card = new _Card(heading);
  const root = view({});
  const pageView = view({ host: document.querySelector('app-shop'), parent: root, component: page });
  const cardView = view({ host: document.querySelector('app-card'), parent: pageView, component: card });
  rendered('app-shop', root, page);
  rendered('app-card', pageView, card);
  rendered('b', cardView);
  // Where a `@defer` block stands in the card's template.
  Object.assign(document.querySelector('b')!.nextSibling!, { __ngContext__: { lView: cardView } });
  publish();
  return { pageView, cardView };
}

const provenance = (selector: string) => angularAdapter().readers().provenanceOf?.(document.querySelector(selector)!);

describe('the component that wrote a node', () => {
  it('is named as it was declared, with its file and the components around it', () => {
    shop();

    expect(provenance('b')).toMatchObject({
      createdBy: 'Card',
      source: { file: 'src/card.ts', line: 9, column: 0 },
      owners: [{ name: 'Card', createdBy: 'Shop' }, { name: 'Shop' }],
    });
  });

  it('is absent for a node no template wrote, which still names what encloses it', () => {
    shop();

    expect(provenance('i')).not.toHaveProperty('createdBy');
    expect(provenance('i')?.owners.map(({ name }) => name)).toEqual(['Card', 'Shop']);
  });

  it('is absent, with no provenance at all, outside the application', () => {
    shop();

    expect(provenance('p')).toBeUndefined();
  });

  it('is named by its class, with no source, when the compiler recorded nothing', () => {
    document.body.innerHTML = '<app-bare></app-bare>';
    rendered('app-bare', view({}), new Unrecorded());
    publish();

    expect(provenance('app-bare')).toEqual({
      createdBy: 'Unrecorded',
      owners: [expect.objectContaining({ name: 'Unrecorded' })],
    });
  });

  it('is the component itself on the element it is attached to, whose frame says who placed it', () => {
    shop();

    expect(provenance('app-card')).toMatchObject({
      createdBy: 'Card',
      owners: [{ name: 'Card', createdBy: 'Shop' }, { name: 'Shop' }],
    });
  });
});

describe('the digest of a component’s inputs', () => {
  const digest = (heading: unknown) => {
    shop(heading);
    return provenance('b')?.owners[0]?.propsDigest;
  };

  it('follows the value, read through a signal', () => {
    expect(digest(() => 'Lamp')).toBe(digest('Lamp'));
    expect(digest('Lamp')).not.toBe(digest('Chair'));
  });

  it('leaves out an input that throws, and does not read into a template', () => {
    const template = (id: number) => ({ _declarationLView: [id] });

    expect(digest(() => { throw new Error('NG0950'); })).toBeDefined();
    expect(digest(template(1))).toBe(digest(template(2)));
    expect(digest([template(1)])).toBe(digest([template(2)]));
  });
});

describe('an overlay', () => {
  it('is found through a container on the opening component’s own host', () => {
    const { cardView } = shop();
    document.querySelector('#overlays')!.innerHTML = '<u><s></s></u>';
    const container = [cardView, true];
    const opened = view({ parent: container });
    rendered('u', opened);
    rendered('s', opened);
    const { portalsOf } = angularAdapter().readers();

    expect(portalsOf?.(document.querySelector('app-shop')!)).toEqual([document.querySelector('u')]);
    expect(portalsOf?.(document.querySelector('b')!)).toEqual([]);
  });
});

describe('a dialog a service opened on a page with two applications', () => {
  /** What every view of one application carries: the record of the application that rendered it. */
  const application = () => ({ changeDetectionScheduler: {} });
  function twoApplications() {
    const [store, chat] = [application(), application()];
    document.body.innerHTML =
      '<app-store ng-version="22.0.0"></app-store><app-chat ng-version="22.0.0"></app-chat><app-dialog><!--container--></app-dialog>';
    rendered('app-store', view({ application: store }));
    rendered('app-chat', view({ application: chat }));
    const opened = view({ application: { ...chat } });
    const dialog = rendered('app-dialog', opened);
    Object.assign(dialog.firstChild!, { __ngContext__: { lView: opened } });
    publish();
    return dialog;
  }

  it('is captured with the application that opened it, and not with the other', () => {
    const dialog = twoApplications();
    const { portalsOf } = angularAdapter().readers();

    expect(portalsOf?.(document.querySelector('app-chat')!)).toEqual([dialog]);
    expect(portalsOf?.(document.querySelector('app-store')!)).toEqual([]);
  });

  it('holds back only the application that opened it while its @defer block loads', () => {
    twoApplications();
    blocks = [{ state: 'loading', triggers: ['on idle'] }];
    const pending = (selector: string) =>
      angularAdapter().settled(document.querySelector(selector)!, request).pending;

    expect(pending('app-chat')).toBe(true);
    expect(pending('app-store')).toBe(false);
  });
});

describe('an overlay placed inside another', () => {
  it('is answered once, with the one that holds it', () => {
    const { cardView } = shop();
    document.querySelector('#overlays')!.innerHTML = '<u><p><s></s></p></u>';
    const outer = rendered('u', view({ parent: [cardView, true] }));
    // Between them stands an element Angular did not render, as in markup set from a string.
    rendered('s', view({ parent: [cardView, true] }));

    expect(angularAdapter().readers().portalsOf?.(document.querySelector('app-shop')!)).toEqual([outer]);
  });
});

describe('a component with a shadow root', () => {
  it('encloses what its shadow root holds', () => {
    shop();
    // Set from a string, so only what it stands in says where it belongs.
    const inside = document.createElement('em');
    document.querySelector('app-card')!.attachShadow({ mode: 'open' }).append(inside);

    const owners = angularAdapter().readers().provenanceOf?.(inside)?.owners.map(({ name }) => name);
    expect(owners).toEqual(['Card', 'Shop']);
  });
});

describe('a menu opened inside a dialog that a service opened', () => {
  it('belongs to the application, as the dialog does', () => {
    shop();
    document.querySelector('#overlays')!.innerHTML = '<app-dialog></app-dialog><menu></menu>';
    const dialog = rendered('app-dialog', view({}));
    const menu = rendered('menu', view({ parent: [dialog, true] }));
    const { portalsOf } = angularAdapter().readers();

    expect(portalsOf?.(document.querySelector('app-shop')!)).toEqual([dialog, menu]);
    expect(portalsOf?.(document.querySelector('app-card')!)).toEqual([]);
    expect(portalsOf?.(dialog)).toEqual([menu]);
  });
});

describe('a @defer block', () => {
  it.each<[boolean, DeferBlock]>([
    [true, { state: 'loading', triggers: ['on interaction'] }],
    [true, { state: 'placeholder', triggers: ['on idle'] }],
    [true, { state: 'initial', triggers: ['on hover', 'on timer(500ms)'] }],
    [false, { state: 'placeholder', triggers: ['on viewport'] }],
    [false, { state: 'placeholder', triggers: ['when open'] }],
    [false, { state: 'loading', incrementalHydrationState: 'dehydrated' }],
    [false, { state: 'complete', triggers: ['on idle'] }],
    [false, { state: 'error', triggers: ['on idle'] }],
    [false, {}],
  ])('is loading: %s, for %o', (loading, block) => {
    shop();
    blocks = [block];

    expect(angularAdapter().settled(document.body, request).pending).toBe(loading);
  });

  it('is named with its trigger, its state and the component whose template holds it', () => {
    shop();
    blocks = [{ state: 'loading', triggers: ['on idle'], rootNodes: [document.querySelector('b')!] }];

    expect(angularAdapter().settled(document.body, request).refusal(0)).toContain(
      '@defer (on idle) written by Card, in its loading state',
    );
  });

  it.each<[boolean, DeferBlock]>([
    [true, { state: 'placeholder', triggers: ['on timer(500ms)'] }],
    [true, { state: 'loading', triggers: ['on idle'], loadingBlock: { minimumTime: 500 } }],
    [true, { state: 'placeholder', triggers: ['on idle'], placeholderBlock: { minimumTime: 500 } }],
    [false, { state: 'loading', triggers: ['on idle'], loadingBlock: { minimumTime: null } }],
  ])('names the clock it is timed by: %s, for %o', (timed, block) => {
    shop();
    blocks = [block];

    expect(angularAdapter().settled(document.body, request).refusal(0).includes('freeze-clock')).toBe(timed);
  });

  it('is found inside a shadow root', () => {
    shop();
    const anchor = document.querySelector('b')!.nextSibling!;
    document.querySelector('app-card')!.attachShadow({ mode: 'open' }).append(anchor);
    blocks = [{ state: 'loading', triggers: ['on idle'] }];

    expect(angularAdapter().settled(document.body, request).pending).toBe(true);
  });

  it('is read through the function Angular 20 and 21 publish', () => {
    shop();
    publish({ ɵgetControlFlowBlocks: undefined, ɵgetDeferBlocks: () => [{ state: 'loading' }] });

    expect(angularAdapter().settled(document.body, request).pending).toBe(true);
  });
});

describe('a page', () => {
  const both = async () => {
    const adapter = angularAdapter();
    const mounted = await adapter.mounted(document.body, request);
    return { mounted, present: [mounted.present, adapter.settled(document.body, request).present] };
  };

  it('without Angular is not present, and nothing is said of it', async () => {
    document.body.innerHTML = '<main></main>';

    expect(await both()).toEqual({ mounted: { present: false, diagnostics: [] }, present: [false, false] });
  });

  it('of a production build is present, and says which setting names its components', async () => {
    document.body.innerHTML = '<app-shop ng-version="22.0.0"></app-shop>';
    Object.assign(document.querySelector('app-shop')!, { __ngContext__: 1 });
    const { mounted, present } = await both();

    expect(present).toEqual([true, true]);
    expect(mounted.diagnostics).toEqual([
      expect.objectContaining({ code: 'angular-names-absent', message: expect.stringContaining('optimization.scripts') }),
    ]);
    expect(angularAdapter().readers()).not.toHaveProperty('provenanceOf');
  });

  it('a server rendered and Angular never started in is present, and is not taken for a production build', async () => {
    document.body.innerHTML = '<app-shop ng-version="22.0.0"></app-shop>';
    const { mounted, present } = await both();

    expect(present).toEqual([true, true]);
    expect(mounted.diagnostics.map(({ code }) => code)).toEqual([]);
  });

  it('that has rendered elsewhere on the page is asked only about scripts, since it is not starting in the subject', async () => {
    shop();
    const asked: string[] = [];
    const outstanding = async (of: 'any' | 'script') => {
      asked.push(of);
      return false;
    };
    const mounting = await angularAdapter().mounted(document.querySelector('p')!, { ...request, outstanding });

    expect(asked).toEqual(['script']);
    expect(mounting.present).toBe(false);
  });

  it('is waited for while a route is on its way, and only for scripts once it has rendered', async () => {
    document.body.innerHTML = '<app-shop ng-version="22.0.0"></app-shop>';
    const asked: string[] = [];
    const outstanding = async (of: 'any' | 'script') => {
      asked.push(of);
      if (asked.length === 1) shop();
      return asked.length < 3;
    };
    await angularAdapter().mounted(document.body, { ...request, outstanding });

    expect(asked).toEqual(['any', 'script', 'script']);
  });
});
