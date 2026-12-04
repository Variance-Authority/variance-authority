import type { Deep, Documented, Entry, Named, Opening, Taken, Use } from '@variance-authority/package/help';
import { NONE } from '@variance-authority/core/segment';
import { joinedQuestionsRows, type JoinedQuestionsRows } from '@variance-authority/sense';
import { THROUGH, USE_KINDS, type Sections } from './store-layout.js';

// compass: variance-authority.report.agent-surface

/** The decoders of one store's rows, which the whole lists and a single row share, and the figures joined over them. */
export type Decoders = ReturnType<typeof decodersOf>;

/**
 * What one store's entries are joined into at read time: who imports each, how
 * often, and the order an opening lists them in. No row stores these, because
 * each is counted across the sites other files own; the addon counts them, as
 * it does for every question.
 */
export interface Joined {
  /** The other packages whose sites import entry `row`, each once, in the order its sites name them. */
  usedBy(row: number): readonly string[];
  /** How many other packages import entry `row`, short of naming them. */
  usedByCount(row: number): number;
  /** How many places import entry `row` by its published path: its sites, those through `default` apart. */
  uses(row: number): number;
  /** The entry rows of opening `row`: by how many other packages import them, then how often, then by name. */
  entriesOf(opening: number): readonly number[];
}

/** The figures the addon joins over the one segment `store`, asked for the first time one is read. */
function joinedOf(store: Uint8Array, { u32, string }: Sections): Joined {
  let held: JoinedQuestionsRows | undefined;
  const columns = (): JoinedQuestionsRows => (held ??= joinedQuestionsRows(store));
  const entryOff = u32('open.entryOff');
  const runOf = (off: Uint32Array, values: Uint32Array, row: number): Uint32Array => values.subarray(off[row] ?? 0, off[row + 1] ?? 0);
  return {
    usedBy: (row) => [...runOf(columns().usedByOff, columns().usedBy, row)].map(string),
    usedByCount: (row) => runOf(columns().usedByOff, columns().usedBy, row).length,
    uses: (row) => columns().uses[row] ?? 0,
    entriesOf: (opening) => [...runOf(entryOff, columns().ranked, opening)],
  };
}

/** {@link Decoders} over `sections`, the sections of the one segment `store`. */
export function decodersOf(store: Uint8Array, sections: Sections): {
  readonly use: (row: number) => Use;
  readonly entry: (row: number) => Entry;
  readonly opening: (row: number) => Opening;
  readonly package: (row: number) => Documented;
  readonly named: (row: number) => Named;
  readonly path: (row: number) => Deep;
  readonly joined: Joined;
} {
  const { bytesOf, u32, string, maybe } = sections;
  const joined = joinedOf(store, sections);
  const nameString = u32('names.name');
  const use = {
    by: u32('use.by'), at: u32('use.at'), line: u32('use.line'), flags: bytesOf('use.flags'),
    throughLine: u32('use.throughLine'), local: u32('use.local'), name: u32('use.name'),
  };
  const useOf = (row: number): Use => {
    const flags = use.flags[row] ?? 0;
    const local = maybe(use.local[row]);
    const through = THROUGH[(flags >> 3) & 3];
    return {
      by: string(use.by[row] ?? NONE),
      at: string(use.at[row] ?? NONE),
      line: use.line[row] ?? 0,
      type: (flags & 1) === 1,
      kind: USE_KINDS[(flags >> 1) & 3] ?? 'source',
      ...(local === undefined ? {} : { local }),
      ...(through === undefined
        ? {}
        : {
            through: {
              kind: through,
              line: use.throughLine[row] ?? 0,
              ...((flags & 32) === 0 ? {} : { throughDefault: true as const }),
              ...((flags & 64) === 0 ? {} : { whole: true as const }),
            },
          }),
    };
  };
  const usesIn = (from: number, to: number): Use[] => {
    const found: Use[] = [];
    for (let row = from; row < to; row += 1) found.push(useOf(row));
    return found;
  };
  const pub = {
    name: u32('pub.name'), kind: u32('pub.kind'), doc: u32('pub.doc'), at: u32('pub.at'),
    sitesOff: u32('pub.sitesOff'), tdOff: u32('pub.tdOff'),
  };
  const pubMore = {
    declared: u32('pub.declared'), line: u32('pub.line'), signature: u32('pub.signature'),
    mentionAt: u32('pub.mentionAt'), mentionLine: u32('pub.mentionLine'), mentionText: u32('pub.mentionText'),
  };
  const entryOf = (row: number): Entry => {
    const signature = maybe(pubMore.signature[row]);
    const doc = maybe(pub.doc[row]);
    const mentionAt = maybe(pubMore.mentionAt[row]);
    return {
      name: string(nameString[pub.name[row] ?? NONE] ?? NONE),
      kind: string(pub.kind[row] ?? NONE),
      at: string(pub.at[row] ?? NONE),
      declared: string(pubMore.declared[row] ?? NONE),
      line: pubMore.line[row] ?? 0,
      ...(signature === undefined ? {} : { signature }),
      ...(doc === undefined ? {} : { doc }),
      ...(mentionAt === undefined
        ? {}
        : { mention: { at: mentionAt, line: pubMore.mentionLine[row] ?? 0, text: string(pubMore.mentionText[row] ?? NONE) } }),
      usedBy: joined.usedBy(row),
      uses: joined.uses(row),
      sites: usesIn(pub.sitesOff[row] ?? 0, pub.sitesOff[row + 1] ?? 0),
      throughDefault: usesIn(pub.tdOff[row] ?? 0, pub.tdOff[row + 1] ?? 0),
    };
  };
  const pkgName = u32('pkg.name');
  const pkgEntry = bytesOf('pkg.entry');
  const pkgOpenOff = u32('pkg.openOff');
  const open = {
    subpath: u32('open.subpath'), source: u32('open.source'), wholeOff: u32('open.wholeOff'),
  };
  const opening = (row: number): Opening => lazily<Opening>({
    subpath: () => string(open.subpath[row] ?? NONE),
    source: () => string(open.source[row] ?? NONE),
    entries: () => joined.entriesOf(row).map(entryOf),
    whole: () => usesIn(open.wholeOff[row] ?? 0, open.wholeOff[row + 1] ?? 0),
  });
  const packageOf = (row: number): Documented => lazily<Documented>({
    name: () => string(pkgName[row] ?? NONE),
    entry: () => pkgEntry[row] === 1,
    openings: () => {
      const found: Opening[] = [];
      for (let at = pkgOpenOff[row] ?? 0; at < (pkgOpenOff[row + 1] ?? 0); at += 1) found.push(opening(at));
      return found;
    },
  });
  const exp = {
    name: u32('exp.name'), at: u32('exp.at'), by: u32('exp.by'), line: u32('exp.line'), doc: u32('exp.doc'),
    kind: bytesOf('exp.kind'), type: bytesOf('exp.type'), bound: u32('exp.bound'), declaration: u32('exp.declaration'),
    boundLine: u32('exp.boundLine'), signature: u32('exp.signature'),
  };
  const named = (row: number): Named => {
    const bound = maybe(exp.bound[row]);
    const declaration = maybe(exp.declaration[row]);
    const boundLine = exp.boundLine[row] ?? NONE;
    const doc = maybe(exp.doc[row]);
    const signature = maybe(exp.signature[row]);
    return {
      name: string(nameString[exp.name[row] ?? NONE] ?? NONE),
      at: string(exp.at[row] ?? NONE),
      by: string(exp.by[row] ?? NONE),
      line: exp.line[row] ?? 0,
      type: exp.type[row] === 1,
      kind: USE_KINDS[exp.kind[row] ?? 0] ?? 'source',
      ...(bound === undefined ? {} : { bound }),
      ...(declaration === undefined ? {} : { declaration }),
      ...(boundLine === NONE ? {} : { boundLine }),
      ...(doc === undefined ? {} : { doc }),
      ...(signature === undefined ? {} : { signature }),
    };
  };
  const deep = {
    specifier: u32('deep.specifier'), by: u32('deep.by'), at: u32('deep.at'), line: u32('deep.line'),
    to: u32('deep.to'), namesOff: u32('deep.namesOff'),
  };
  const path = (row: number): Deep => {
    const to = maybe(deep.to[row]);
    const names: Taken[] = [];
    for (let at = deep.namesOff[row] ?? 0; at < (deep.namesOff[row + 1] ?? 0); at += 1) {
      names.push({ name: string(use.name[at] ?? NONE), ...useOf(at) });
    }
    return {
      specifier: string(deep.specifier[row] ?? NONE),
      by: string(deep.by[row] ?? NONE),
      at: string(deep.at[row] ?? NONE),
      line: deep.line[row] ?? 0,
      ...(to === undefined ? {} : { to }),
      names,
    };
  };
  return { use: useOf, entry: entryOf, opening, package: packageOf, named, path, joined };
}

/**
 * An object whose fields are computed the first time each is read, and held
 * from then on. Each field is enumerable, so the object spreads and compares as
 * the plain value it stands for.
 */
export function lazily<T extends object>(fields: { readonly [K in keyof T]: () => T[K] }): T {
  const held = {} as T;
  for (const key of Object.keys(fields) as (keyof T & string)[]) {
    Object.defineProperty(held, key, {
      enumerable: true,
      configurable: true,
      get(): T[typeof key] {
        const value = fields[key]();
        Object.defineProperty(held, key, { value, enumerable: true, writable: false, configurable: false });
        return value;
      },
    });
  }
  return held;
}
