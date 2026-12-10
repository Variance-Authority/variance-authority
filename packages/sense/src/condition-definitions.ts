// compass: variance-authority.reach.source-scan

import { native, nativeRefusal } from './addon.js';

/** One complete source declaration bound by a condition reference. */
export interface ConditionDefinition {
  readonly name: string;
  readonly line: number;
  readonly end: number;
}

/** Source dependencies, with bindings that require a separate answer kept unknown. */
export interface ConditionDefinitions {
  readonly definitions: readonly ConditionDefinition[];
  readonly unresolved: readonly string[];
  /** Bindings not followed at the traversal bound; their descendants are unknown. */
  readonly more: number;
  readonly unread?: string | null;
}

/** Same-file const initializers bound by conditions in the given source lines. Values are not executed. */
export function conditionDefinitions(file: string, source: string, first: number, last: number): ConditionDefinitions {
  const scanner = native();
  if (scanner?.conditionDefinitions === undefined) {
    throw new Error(`condition bindings need the native scanner: ${nativeRefusal() ?? 'build the scanner again'}`);
  }
  return scanner.conditionDefinitions(file, source, first, last);
}
