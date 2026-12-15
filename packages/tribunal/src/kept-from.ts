/** The place that keeps a picture, as text. It is in shared addresses, so what is written once is always read. */
export type KeptFrom =
  | { readonly side: 'before' | 'after'; readonly build: string }
  | { readonly side: 'baseline'; readonly renderer: string; readonly label: string };

/** `after:<build>`, `before:<build>` or `baseline:<renderer digest>:<label>`. */
export function fromText(from: KeptFrom): string {
  return from.side === 'baseline' ? `baseline:${from.renderer}:${from.label}` : `${from.side}:${from.build}`;
}

/** `undefined` for text that names no place. */
export function fromOf(text: string): KeptFrom | undefined {
  const [side, ...rest] = text.split(':');
  if (side === 'before' || side === 'after') return { side, build: rest.join(':') };
  if (side !== 'baseline') return undefined;
  const [renderer = '', ...label] = rest;
  return { side, renderer, label: label.join(':') };
}
