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
 * A page is sent {@link createHanded} as source: it closes over nothing.
 */

/** What a tap asks of the spelling. */
interface Handed {
  /** Each name with its value: the bindings `values` holds, then each path below one that can be read. */
  said(names: readonly string[], values: readonly unknown[]): string[];
  /** Ask the namers in `scope`'s kind array, as it holds them then, what each object is. */
  nameIn(scope: object): void;
}

/** A spelling whose refs last as long as it does, so a module's bindings, held once, still name what a later case is handed. */
function createHanded(): Handed {
  const sightings = new WeakMap<object, { ref: string; kind?: string }>();
  let refs = 0;
  const describe = Function.prototype.toString;
  const KIND = Symbol.for('variance-authority.story.kind');
  let namers: { [KIND]?: unknown } | undefined;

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

  // What a path a guard tests one level below a binding holds — `o.constructor`, `key[1]` — named after the bindings
  // and handed no value, so the instrumented code never reads it. It is read the way `kindOf` reads: own data
  // properties up the prototype chain, never a getter and never through a proxy. A property no link holds is
  // `undefined`, as the code reads it; one behind a getter or a proxy, or below `null` or `undefined`, is left out,
  // and so is every one where no proxy can be told apart. Below a string or a number it is read from the wrapper the
  // code's own read makes.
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
        if (isProxy === undefined || isProxy(link) === true) return absent;
        const own = Object.getOwnPropertyDescriptor(link, key);
        if (own !== undefined) return Object.hasOwn(own, 'value') ? { value: own.value as unknown } : absent;
      }
      return { value: undefined };
    } catch {
      return absent;
    }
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
    nameIn(scope) {
      namers = scope as { [KIND]?: unknown };
    },
  };
}

export = { createHanded };
