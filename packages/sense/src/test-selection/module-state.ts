// compass: variance-authority.reach.crossings
/**
 * The module bindings that recorded functions write, and each write:
 * `variance coverage --module-state`.
 *
 * The addon says which functions of a module's text change its own top-level
 * bindings (`native/src/module_writes.rs`), in the text the record ran over,
 * and the record says which functions it holds. The two are joined by a
 * region's address, so a binding two suites recorded is one binding, and a
 * function no record holds is not named.
 */

import { codeUnitOrder } from '@variance-authority/core/segment';
import { addressKey } from './carried-rows.js';
import { regionAddresses } from './case-motion.js';
import type { CountedSuite } from './coverage-count.js';
import { withoutTests } from './coverage-owner.js';
import { moduleWrites, type ModuleWrite, type RecordOfRows } from './region-effects.js';

/** One write a function makes to a binding of its module. */
export interface StateWrite {
  /** In the numbers of the text the record ran over. */
  readonly line: number;
  readonly kind: ModuleWrite['kind'];
  /** The changing method called, for `method`. */
  readonly method?: string;
}

/** One top-level binding, and every write a recorded function makes to it. */
export interface StateBinding {
  readonly file: string;
  readonly name: string;
  /** The line it is declared on. */
  readonly line: number;
  /** In line order. */
  readonly writes: readonly StateWrite[];
}

/** The answer of {@link moduleState}: what it found, and what it could not read. */
export interface ModuleState {
  /** By file, then by line. */
  readonly bindings: readonly StateBinding[];
  /** Each recorded module whose text was not read, with why. */
  readonly unread: readonly { readonly file: string; readonly why: string }[];
}

/** Each written binding of the modules `suites` hold, test files left out; `records` says, suite for suite, which text its rows are said in. */
export function moduleState(root: string, suites: readonly CountedSuite[], records: readonly RecordOfRows[]): ModuleState {
  const bindings = new Map<string, { readonly file: string; readonly name: string; readonly line: number; readonly writes: Map<string, StateWrite> }>();
  const unread = new Map<string, string>();
  for (const [suite, { index }] of withoutTests(suites).entries()) {
    const read = moduleWrites(root, new Map(index.modules.map(({ file }) => [file, records[suite]])));
    for (const { file, blocks } of index.modules) {
      const found = read.get(file)!;
      if ('unread' in found) {
        unread.set(file, found.unread);
        continue;
      }
      const held = new Set(regionAddresses(blocks).map(([address]) => address));
      if (found.length > 0 && !found.some(({ address }) => held.has(address))) {
        unread.set(file, 'the record holds none of the functions that write');
        continue;
      }
      // Two suites may have run two texts of a file, so a write is joined by its function and its place in it, never by its line.
      const seen = new Map<string, number>();
      for (const { address, binding: name, declared, line, kind, method } of found) {
        const write = addressKey([name, address, kind, method ?? ''].join('\0'), seen);
        if (!held.has(address)) continue;
        const key = `${file}\0${name}`;
        let binding = bindings.get(key);
        if (binding === undefined) bindings.set(key, (binding = { file, name, line: declared, writes: new Map() }));
        if (!binding.writes.has(write)) binding.writes.set(write, { line, kind, ...(method === undefined ? {} : { method }) });
      }
    }
  }
  return {
    bindings: [...bindings.values()]
      .map((binding): StateBinding => ({ ...binding, writes: [...binding.writes.values()].sort((left, right) => left.line - right.line) }))
      .sort((left, right) => codeUnitOrder(left.file, right.file) || left.line - right.line),
    unread: [...unread].map(([file, why]) => ({ file, why })).sort((left, right) => codeUnitOrder(left.file, right.file)),
  };
}
