import type { ComponentBands, ElementChange } from '@variance-authority/core/attribute';

/** One entry of `moved`, in the words the text answer and the HTML page print. */
export interface MovedWords {
  readonly role: 'cause' | 'collateral';
  readonly component: string;
  /** What differs, and how much its box grew: `geometry, token; box +12 × +6 px`. */
  readonly what: string;
  /** Each element it gained or lost: `heading "Your profile" removed`. */
  readonly elements: readonly string[];
  /** Each declared value that changed: `padding-top 12px → 30px`. */
  readonly changed: readonly string[];
}

/**
 * What a component's hashes say changed in it, and which elements and
 * declared values did.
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
    elements: elementWords(entry.elements ?? []),
    changed: (entry.changed ?? []).map(
      (change) => `${change.property} ${valuesOf(change.from)} → ${valuesOf(change.to)}`,
    ),
  };
}

/** Lines printed for one component before the rest are counted. */
const ELEMENT_LINES = 10;

/** Characters of a label: enough to know the element, and not the paragraph it holds. */
const LABEL_LENGTH = 80;

/** One element, as every surface words it: `heading "Your profile" removed`. */
export function elementWord({ presence, kind, label }: ElementChange): string {
  return `${label === undefined ? kind : `${kind} "${shortened(label)}"`} ${presence}`;
}

/** Equal elements on one line with a count, so forty rows do not bury the heading that left. */
function elementWords(elements: readonly ElementChange[]): readonly string[] {
  const lines = new Map<string, { readonly presence: ElementChange['presence']; count: number }>();
  for (const change of elements) {
    const words = elementWord(change);
    const line = lines.get(words);
    if (line === undefined) lines.set(words, { presence: change.presence, count: 1 });
    else line.count += 1;
  }

  const all = [...lines];
  const rest = all.slice(ELEMENT_LINES).map(([, line]) => line);
  const left = (['removed', 'added'] as const)
    .map((presence) => ({
      presence,
      count: rest.reduce((sum, line) => sum + (line.presence === presence ? line.count : 0), 0),
    }))
    .filter(({ count }) => count > 0)
    .map(({ presence, count }) => `${count} more ${presence}`);
  return [
    ...all.slice(0, ELEMENT_LINES).map(([words, { count }]) => (count === 1 ? words : `${words} ×${count}`)),
    ...(left.length === 0 ? [] : [left.join(', ')]),
  ];
}

function shortened(label: string): string {
  if (label.length <= LABEL_LENGTH) return label;
  // Never half of a character that takes two units, such as an emoji.
  return `${label.slice(0, LABEL_LENGTH - 1).replace(/[\uD800-\uDBFF]$/, '')}…`;
}

function grownBy(grew: { readonly width: number; readonly height: number }): string {
  const signed = (value: number): string => `${value > 0 ? '+' : ''}${value}`;
  return `box ${signed(grew.width)} × ${signed(grew.height)} px`;
}

/** An empty side is a property no node declared, which is a reading and not a gap. */
function valuesOf(values: readonly string[]): string {
  return values.length === 0 ? '(not declared)' : values.join(', ');
}
