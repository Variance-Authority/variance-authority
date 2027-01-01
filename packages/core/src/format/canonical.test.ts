import { describe, expect, it } from 'vitest';
import { canonicalize, canonicalNumber } from './canonical.js';
import { digestValue } from './hash.js';
import { propsDigest } from './provenance.js';

describe('canonicalize', () => {
  it('orders keys independently of insertion order', () => {
    expect(canonicalize({ b: 1, a: 2 })).toBe(canonicalize({ a: 2, b: 1 }));
  });

  it('orders keys at every depth', () => {
    const one = { outer: { z: [{ b: 1, a: 2 }] } };
    const two = { outer: { z: [{ a: 2, b: 1 }] } };
    expect(canonicalize(one)).toBe(canonicalize(two));
  });

  it('preserves array order, which is meaningful', () => {
    expect(canonicalize([1, 2])).not.toBe(canonicalize([2, 1]));
  });

  it('omits undefined members rather than emitting null', () => {
    // ADR-0002: absence must be structural, so an unobservable dimension never
    // collides with an observed-and-empty one.
    expect(canonicalize({ a: 1, b: undefined })).toBe('{"a":1}');
    expect(canonicalize({ a: 1, b: null })).not.toBe(canonicalize({ a: 1, b: undefined }));
  });

  it('does not confuse a string with the number that prints the same', () => {
    expect(canonicalize({ a: 1 })).not.toBe(canonicalize({ a: '1' }));
  });

  it('rejects non-finite numbers instead of hashing a failed measurement', () => {
    expect(() => canonicalize({ width: Number.NaN })).toThrow(RangeError);
    expect(() => canonicalize({ width: Number.POSITIVE_INFINITY })).toThrow(RangeError);
  });

  it('normalizes negative zero, a routine product of layout arithmetic', () => {
    expect(canonicalNumber(-0)).toBe('0');
    expect(canonicalize({ x: -0 })).toBe(canonicalize({ x: 0 }));
  });
});

describe('digestValue', () => {
  it('is stable across runs', () => {
    expect(digestValue({ a: [1, 'two', true, null] })).toBe(
      digestValue({ a: [1, 'two', true, null] }),
    );
  });

  it('is prefixed so an algorithm change is greppable', () => {
    expect(digestValue({})).toMatch(/^v1:[0-9a-f]{32}$/);
  });
});

describe('propsDigest', () => {
  it('ignores the identity churn of a re-created inline closure', () => {
    // The over-invalidation half of spec §11.2: a fresh arrow every render must
    // not report every subject as changed on every build.
    expect(propsDigest({ onClick: () => {} })).toBe(propsDigest({ onClick: () => {} }));
  });

  it('distinguishes named handlers', () => {
    function handleSave(): void {}
    function handleDelete(): void {}
    expect(propsDigest({ onClick: handleSave })).not.toBe(propsDigest({ onClick: handleDelete }));
  });

  it('is insensitive to prop declaration order', () => {
    expect(propsDigest({ size: 'lg', tone: 'primary' })).toBe(
      propsDigest({ tone: 'primary', size: 'lg' }),
    );
  });

  it('separates an explicit undefined from an absent prop', () => {
    expect(propsDigest({ tone: undefined })).not.toBe(propsDigest({}));
  });

  it('digests a React element by type, not identity', () => {
    const element = (type: unknown) => ({
      $$typeof: Symbol.for('react.transitional.element'),
      type,
      props: {},
    });
    const Icon = function Icon(): null { return null; };
    const Avatar = function Avatar(): null { return null; };

    expect(propsDigest({ slot: element(Icon) })).toBe(propsDigest({ slot: element(Icon) }));
    expect(propsDigest({ slot: element(Icon) })).not.toBe(propsDigest({ slot: element(Avatar) }));
  });

  it('terminates on a cyclic prop graph', () => {
    const node: Record<string, unknown> = { name: 'root' };
    node['self'] = node;
    expect(() => propsDigest({ node })).not.toThrow();
  });

  it('names a DOM node instead of walking into it', () => {
    // The crash this closes. `Object.keys` on a React-rendered element returns
    // `__reactFiber$…`, so walking one walks the fiber graph — which is shared
    // along many paths, and the cycle guard unwinds on exit by design. On a real
    // story that is an out-of-memory kill of the renderer process, taking the
    // capture with it. Duck-typed rather than `instanceof Node`, so this holds
    // in Node as well as in a page.
    const element = { nodeType: 1, nodeName: 'DIV', __reactFiber$abc: {} };
    element.__reactFiber$abc = { back: element, huge: Array.from({ length: 50 }, () => element) };

    expect(propsDigest({ canvasElement: element })).toBe(
      propsDigest({ canvasElement: { nodeType: 1, nodeName: 'DIV' } }),
    );

    // And it is still a *shape*: two different elements are two different props.
    expect(propsDigest({ target: { nodeType: 1, nodeName: 'DIV' } })).not.toBe(
      propsDigest({ target: { nodeType: 1, nodeName: 'SPAN' } }),
    );
  });

  it('names an Angular view instead of walking into it, wherever a prop holds one', () => {
    // A template or a container holds the view it was declared in, and through
    // it the application, so its digest would move with every page around it.
    for (const slot of ['_declarationLView', '_lContainer', '_lView']) {
      const template = (id: number) => ({ [slot]: [id] });

      expect(propsDigest({ cell: template(1) })).toBe(propsDigest({ cell: template(2) }));
      expect(propsDigest({ column: { cell: template(1) } })).toBe(propsDigest({ column: { cell: template(2) } }));
    }
  });

  it('stops at a budget rather than walking a graph that shares everything', () => {
    // The second guard, for a graph nobody meant to hand us. Sharing is not a
    // cycle — every path is finite — so the cycle guard cannot see it, and the
    // walk is exponential in the sharing. A digest that gives up is a subject
    // attributed vaguely; a digest that does not is a dead browser.
    let level: Record<string, unknown> = { leaf: true };
    for (let depth = 0; depth < 40; depth += 1) level = { a: level, b: level };

    const started = Date.now();
    expect(() => propsDigest({ level })).not.toThrow();
    expect(Date.now() - started).toBeLessThan(2_000);
  });

  it('treats a repeated sibling reference as shared, not cyclic', () => {
    // The cycle guard must unwind on exit, or two references to one object
    // would digest differently depending on traversal order.
    const shared = { tone: 'primary' };
    expect(propsDigest({ a: shared, b: shared })).toBe(
      propsDigest({ a: { tone: 'primary' }, b: { tone: 'primary' } }),
    );
  });
});

describe('a prop holding an object Vue marked', () => {
  /** A rendered node as Vue marks one: it holds the element, the instance and the app. */
  const vnode = (type: unknown, el: object) => ({ __v_isVNode: true, __v_skip: true, type, el });

  it('names a component that was passed as a value, so that the checkout it was built in does not reach the digest', () => {
    const icon = (root: string, name = 'Star') => ({ __name: name, __file: `${root}/src/${name}.vue`, setup: () => {} });
    const held = propsDigest({ icon: icon('/home/a') });
    expect(propsDigest({ icon: icon('/builds/b') })).toBe(held);
    expect(propsDigest({ icon: icon('/home/a', 'Moon') })).not.toBe(held);
  });

  it('digests a rendered node as its type, not as the page it was mounted into', () => {
    const held = propsDigest({ icon: vnode({ name: 'Star' }, { mounted: 1 }) });
    expect(propsDigest({ icon: vnode({ name: 'Star' }, { mounted: 2 }) })).toBe(held);
    expect(propsDigest({ icon: vnode({ __name: 'Moon' }, { mounted: 1 }) })).not.toBe(held);
    expect(propsDigest({ icon: vnode('svg', { mounted: 1 }) })).not.toBe(held);
  });

  it('digests a ref as the value it holds, not as the effects that read it', () => {
    const ref = (value: unknown, version: number) => ({ __v_isRef: true, _value: value, dep: { version } });
    expect(propsDigest({ open: ref(true, 1) })).toBe(propsDigest({ open: ref(true, 2) }));
    expect(propsDigest({ open: ref(true, 1) })).not.toBe(propsDigest({ open: ref(false, 1) }));
  });

  it('digests what the application marked raw as it digests any other object', () => {
    const raw = (icon: string) => Object.defineProperty({ icon }, '__v_skip', { value: true });
    expect(propsDigest({ of: raw('star') })).not.toBe(propsDigest({ of: raw('moon') }));
    expect(propsDigest({ of: raw('star') })).toBe(propsDigest({ of: { icon: 'star' } }));
  });

  it('names a component instance, whatever application it reaches', () => {
    const instance = (name: string, app: object) => ({ vnode: vnode({ name }, app), type: { name }, app });
    const exposed = (name: string, app: object) => ({ __v_skip: true, $: instance(name, app), _: app });
    for (const held of [instance, exposed]) {
      expect(propsDigest({ on: held('Map', { a: 1 }) })).toBe(propsDigest({ on: held('Map', { a: 2 }) }));
      expect(propsDigest({ on: held('Map', {}) })).not.toBe(propsDigest({ on: held('List', {}) }));
    }
  });
});
