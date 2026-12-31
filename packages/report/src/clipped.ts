const CHARACTERS = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

/** Cut to `limit` between the characters a reader sees, so an emoji is never halved. */
export function clipped(text: string, limit: number): string {
  const characters: string[] = [];
  for (const { segment } of CHARACTERS.segment(text)) {
    if (characters.length === limit) return `${characters.slice(0, -1).join('').trimEnd()}…`;
    characters.push(segment);
  }
  return text;
}
