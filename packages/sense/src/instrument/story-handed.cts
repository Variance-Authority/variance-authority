// compass: variance-authority.reach.story
/**
 * How a story spells what a region was handed: each name the walk wrote with
 * its value, as `c=ref1 Object, tax=2`. See [`story-tap.cts`](story-tap.cts),
 * whose `handed` and `holds` notes these are.
 *
 * A primitive is shown as it is, and a string is cut. An object is a ref and a
 * word: the ref is its identity, the same wherever it is handed, so a reader
 * follows one value from a provider to its consumer, and the word is what it
 * is, read without calling any of its code. What it holds is never shown.
 *
 * A framework that renders components can say whose call it is: a function it
 * puts at the realm's `Symbol.for('variance-authority.story.instance')`
 * answers, while a component runs, its function, its instance's number and its
 * render's. The component's own note then opens with both, `#3.2`. A reader
 * follows one instance from render to render by them, and a number that is
 * missing is a render the story did not keep.
 *
 * A page is sent {@link createHanded} as source: it closes over nothing.
 */

/** What a tap asks of the spelling. */
interface Handed {
  /** Each name with its value: the bindings `values` holds, then each path below one that can be read. */
  said(names: readonly string[], values: readonly unknown[]): string[];
  /**
   * What a function's `return` gave, when it is a primitive, or its `throw` threw: an object thrown is its kind and,
   * read as `kindOf` reads, its own `message`, `RangeError 'no *'`, and never a ref, which only one run's numbering holds.
   */
  gave(value: unknown, threw: boolean): string | undefined;
  /** `#3.2 ` where `own`, the function a call handed itself as, is the component the framework is rendering, and nothing for any other. */
  rendering(own: unknown): string;
  /** Ask the namers in `scope`'s kind array, as it holds them then, what each object is, and its frameworks whose call it is. */
  nameIn(scope: object): void;
}

/** A spelling whose refs last as long as it does, so a module's bindings, held once, still name what a later case is handed. */
function createHanded(): Handed {
  const sightings = new WeakMap<object, { ref: string; kind?: string }>();
  let refs = 0;
  const describe = Function.prototype.toString;
  const KIND = Symbol.for('variance-authority.story.kind');
  const INSTANCE = Symbol.for('variance-authority.story.instance');
  let namers: { [KIND]?: unknown; [INSTANCE]?: unknown } | undefined;

  // What the realm's frameworks call an object, from the first namer that answers: a framework that knows its own
  // objects better names them, as `@variance-authority/react/story` answers `react.memo` for a memo. One that throws
  // or answers anything but a word is passed over.
  const named = (value: object): string | undefined => {
    const asked = namers?.[KIND];
    if (!Array.isArray(asked)) return undefined;
    for (const namer of asked) {
      if (typeof namer !== 'function') continue;
      try {
        const kind: unknown = namer(value);
        if (typeof kind === 'string' && kind !== '') return kind;
      } catch {
        // A namer that cannot tell is not the story's failure.
      }
    }
    return undefined;
  };

  // What an object is, in a word, read without running any of its code: no getter, no `toString` of its own, no proxy
  // trap. Node is asked at run time, since this source is also sent to a page. FIXME: a page cannot tell, so runs it.
  const isProxy = globalThis.process?.getBuiltinModule?.('node:util').types.isProxy;
  const kindOf = (value: object): string => {
    // A proxy is told before any namer reads it, since a namer's read runs its traps.
    if (isProxy?.(value) === true) return 'proxy';
    const framed = named(value);
    if (framed !== undefined) return framed;
    try {
      if (typeof value === 'function') {
        const name = Object.getOwnPropertyDescriptor(value, 'name')?.value;
        const named = typeof name === 'string' && name !== '' ? ` ${name}` : '';
        return describe.call(value).startsWith('class') ? `class${named}` : `function${named}`;
      }
      if (Array.isArray(value)) return `Array(${value.length})`;
      const prototype = Object.getPrototypeOf(value) as object | null;
      if (prototype === null || isProxy?.(prototype) === true) return 'Object';
      const made = Object.getOwnPropertyDescriptor(prototype, 'constructor')?.value;
      const name = typeof made === 'function' && isProxy?.(made) !== true ? Object.getOwnPropertyDescriptor(made, 'name')?.value : undefined;
      return typeof name === 'string' && name !== '' ? name : 'Object';
    } catch {
      return 'Object';
    }
  };

  const shown = (value: unknown): string => {
    if (typeof value === 'string') {
      const cut = value.length > 39 ? `${value.slice(0, 39)}…` : value;
      // One note is one line: a string's own line breaks are spelled.
      return `'${cut.replace(/\r/g, '\\r').replace(/\n/g, '\\n')}'`;
    }
    if (typeof value === 'bigint') return `${value}n`;
    if ((typeof value !== 'object' && typeof value !== 'function') || value === null) return String(value);
    let sighting = sightings.get(value);
    if (sighting === undefined) {
      refs += 1;
      sighting = { ref: `ref${refs}` };
      sightings.set(value, sighting);
    }
    // A function's kind is its source's first word and its name, which do not change.
    if (typeof value !== 'function') return `${sighting.ref} ${kindOf(value)}`;
    sighting.kind ??= kindOf(value);
    return `${sighting.ref} ${sighting.kind}`;
  };

  // What a path a guard tests one level below a binding holds (`o.constructor`, `key[1]`), named after the bindings
  // with no value handed, read as `kindOf` reads: own data properties up the prototype chain, never a getter or a proxy;
  // one no link holds is `undefined`, and one a getter or a proxy holds, or where no proxy can be told, is left out.
  const absent = Symbol('absent');
  const object = (value: unknown): value is object => value !== null && (typeof value === 'object' || typeof value === 'function');
  const below = (names: readonly string[], values: readonly unknown[], path: string): { value: unknown } | typeof absent => {
    const dot = path.search(/[.[]/u);
    const key = path[dot] === '.' ? path.slice(dot + 1) : path.slice(dot + 1, -1);
    const root = values[names.indexOf(path.slice(0, dot))];
    // Below `null` or `undefined` the code throws; below another primitive it reads the primitive's wrapper.
    if (root === null || root === undefined) return absent;
    let link: unknown = Object(root);
    try {
      for (; object(link); link = Object.getPrototypeOf(link) as unknown) {
        const own = ownData(link, key);
        if (own !== undefined) return own;
      }
      return { value: undefined };
    } catch {
      return absent;
    }
  };
  // `link`'s own data property `key`, or `undefined` where it has none; `absent` where reading it would run a getter or
  // a proxy trap, or no proxy can be told. It may throw, as a revoked proxy's descriptor does: its callers catch.
  const ownData = (link: object, key: string): { value: unknown } | typeof absent | undefined => {
    if (isProxy === undefined || isProxy(link) === true) return absent;
    const own = Object.getOwnPropertyDescriptor(link, key);
    if (own === undefined) return undefined;
    return Object.hasOwn(own, 'value') ? { value: own.value as unknown } : absent;
  };

  return {
    said(names, values) {
      const said = names.slice(0, values.length).map((name, index) => `${name}=${shown(values[index])}`);
      for (const path of names.slice(values.length)) {
        const held = below(names, values, path);
        if (held !== absent) said.push(`${path}=${shown(held.value)}`);
      }
      return said;
    },
    gave(value, threw) {
      if (!object(value)) return typeof value === 'symbol' ? undefined : shown(value);
      if (!threw) return undefined;
      // Where no proxy can be told, as in a page, naming the object could run its traps: it is only an object.
      if (isProxy === undefined) return 'object';
      const kind = kindOf(value);
      if (kind === 'proxy') return kind;
      let message: unknown;
      try {
        const own = ownData(value, 'message');
        if (own !== undefined && own !== absent) message = own.value;
      } catch {
        // What cannot be read without the thrown value's own code is left out.
      }
      return typeof message === 'string' ? `${kind} ${shown(message)}` : kind;
    },
    rendering(own) {
      const asked = namers?.[INSTANCE];
      if (typeof asked !== 'function') return '';
      try {
        const now = asked() as { instance: number; render: number; component: unknown } | undefined;
        // What the component calls is asked too, so only the function the framework names is marked.
        return now === undefined || now.component !== own ? '' : `#${now.instance}.${now.render} `;
      } catch {
        // A framework that cannot tell is not the story's failure.
        return '';
      }
    },
    nameIn(scope) {
      namers = scope as { [KIND]?: unknown; [INSTANCE]?: unknown };
    },
  };
}

export = { createHanded };
