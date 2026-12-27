/**
 * The top-level declarations a module reader harvests, as the native reader
 * (`native/read/src/harvest.rs`) hands them over.
 */

/** A source span in the UTF-16 offsets JavaScript strings use. */
export interface TextSpan {
  readonly start: number;
  readonly end: number;
  /**
   * What it spans, as written: inside a doc's marks, and up to where a
   * declaration's body opens, nothing trimmed. A half of a surrogate pair the
   * span cuts reads as U+FFFD. Absent when the reader kept none.
   */
  readonly text?: string;
}

export type SourceSymbolKind =
  | 'function'
  | 'class'
  | 'interface'
  | 'type'
  | 'enum'
  | 'namespace'
  | 'var'
  | 'let'
  | 'const'
  | 'using'
  | 'await using'
  | 'object'
  // A name destructured out of a value, or set to a whole required module.
  | 'binding'
  // The other languages' readers.
  | 'struct'
  | 'union'
  | 'trait'
  | 'static'
  | 'module'
  | 'macro'
  | 'record'
  | 'annotation'
  | 'protocol'
  | 'actor'
  | 'property'
  | 'variable';

/** Whether a declaration of `kind` is a type alone: nothing of it is left when the file runs. */
export const isTypeOnly = (kind: string): boolean => kind === 'interface' || kind === 'type';

/**
 * Who can name a declaration when no export of its file binds it, as the reader
 * of its language knows: its file alone (an ES module, a Swift or Kotlin
 * `private`), its module and the modules inside it (a Rust item that is not
 * `pub`), or any module that imports it by name, kept out of `from … import *`
 * by a leading underscore or by `__all__` (Python), or its package (a Java
 * type without `public`). Absent when the reader
 * cannot tell.
 */
export type SourceSymbolReach = 'file' | 'module' | 'underscore' | 'all' | 'package';

/** One top-level declaration, reduced while the parser still holds its AST. */
export interface SourceSymbol {
  readonly name: string;
  readonly kind: SourceSymbolKind;
  readonly line: number;
  /** The line it ends on. */
  readonly endLine: number;
  readonly signature?: TextSpan;
  readonly doc?: TextSpan;
  readonly reach?: SourceSymbolReach;
  /**
   * The types it writes after `extends`, `implements` or Kotlin's `:`, each as
   * it spells the name. Only the Java and Kotlin reader reads them, so a
   * declaration of another language carries none.
   */
  readonly supertypes?: readonly string[];
  /**
   * How a Rust item is exported to JavaScript: through `#[napi]` or
   * `#[wasm_bindgen]`, under the name JavaScript reads it by. A declaration of
   * another language carries none.
   */
  readonly jsExport?: { readonly through: 'napi' | 'wasm-bindgen'; readonly name: string };
}
