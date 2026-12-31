import type { ComponentBands } from '@variance-authority/core/attribute';

/** One entry of `moved`, in the words the text answer and the HTML page print. */
export interface MovedWords {
  readonly role: 'cause' | 'collateral';
  readonly component: string;
  /** What differs, and how much its box grew: `geometry, token; box +12 × +6 px`. */
  readonly what: string;
  /** Each declared value that changed: `padding-top 12px → 30px`. */
  readonly changed: readonly string[];
}

/**
 * What a component's hashes say changed in it, and which declared values did.
 *
 * Here because the text answer and the HTML page both print it, and a reviewer
 * and an agent have to be told the same thing about one edit.
 */
export function movedWords(entry: ComponentBands): MovedWords {
  return {
    role: entry.cause ? 'cause' : 'collateral',
    component: entry.component,
    what: [
      entry.presence ?? entry.bands.join(', '),
      ...(entry.grew === undefined ? [] : [grownBy(entry.grew)]),
    ].join('; '),
    changed: (entry.changed ?? []).map(
      (change) => `${change.property} ${valuesOf(change.from)} → ${valuesOf(change.to)}`,
    ),
  };
}

function grownBy(grew: { readonly width: number; readonly height: number }): string {
  const signed = (value: number): string => `${value > 0 ? '+' : ''}${value}`;
  return `box ${signed(grew.width)} × ${signed(grew.height)} px`;
}

/** An empty side is a property no node declared, which is a reading and not a gap. */
function valuesOf(values: readonly string[]): string {
  return values.length === 0 ? '(not declared)' : values.join(', ');
}
