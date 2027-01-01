import { hunksOf, type LineRange } from '@variance-authority/sense/change';

/** One run of changed lines: those it removed as the old side numbers them, and those it wrote as the new side does. */
export interface ChangedBlock {
  readonly removed?: LineRange;
  readonly written?: LineRange;
}

/**
 * The changed blocks of each file `diff` holds hunks of. A hunk's body says
 * which they are and not its header: git's config can join two hunks over the
 * lines between them, and context lines widen every one.
 */
export function blocksOf(diff: string): ReadonlyMap<string, readonly ChangedBlock[]> {
  return new Map([...hunksOf(diff)].map(([file, hunks]) => {
    // How far the hunks above moved the new side from the old one.
    let moved = 0;
    return [file, hunks.flatMap(({ at, count, lines }) => {
      const blocks: { removed?: LineRange; written?: LineRange }[] = [];
      let open: (typeof blocks)[number] | undefined;
      // A hunk that holds no old line stands after the line it names.
      let old = at + (count === 0 ? 1 : 0);
      let now = old + moved;
      for (const text of lines) {
        // `\ No newline at end of file` is about the line above, and not one itself.
        if (text.startsWith('\\')) continue;
        const side = text.startsWith('-') ? 'removed' : text.startsWith('+') ? 'written' : undefined;
        if (side === undefined) open = undefined;
        else {
          if (open === undefined) blocks.push((open = {}));
          const line = side === 'removed' ? old : now;
          open[side] = { start: open[side]?.start ?? line, end: line };
        }
        if (side !== 'written') old += 1;
        if (side !== 'removed') now += 1;
      }
      moved = now - old;
      return blocks;
    })];
  }));
}
