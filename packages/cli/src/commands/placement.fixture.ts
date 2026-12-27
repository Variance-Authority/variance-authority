import { placeAcross, type Hunk, type Placement } from '@variance-authority/sense/change';

/**
 * The placement of a file whose recorded text was `recorded` and whose held text
 * is `held`, which one edit parts. A test that stands one in for the frame gives
 * two real texts, so the regions are placed by the rule the command places by.
 */
export function editedTo(held: string, recorded: string): Placement {
  const back = placeAcross(held, recorded)!;
  return {
    frame: held === recorded ? 'recorded' : 'mapped',
    recorded,
    edit: { held, hunks: oneHunk(recorded.split('\n'), held.split('\n')) },
    place: placeAcross(recorded, held)!,
    recordedLine: (line) => {
      const was = back({ startLine: line, endLine: line });
      return was === undefined || was.moved ? undefined : was.lines.startLine;
    },
  };
}

/** The lines between what the two texts open and close with, as git numbers a hunk without context: an empty side starts at the line before it. */
function oneHunk(old: readonly string[], now: readonly string[]): readonly Hunk[] {
  let head = 0;
  while (head < old.length && head < now.length && old[head] === now[head]) head += 1;
  let tail = 0;
  while (tail < old.length - head && tail < now.length - head && old[old.length - 1 - tail] === now[now.length - 1 - tail]) tail += 1;
  const [oldCount, newCount] = [old.length - head - tail, now.length - head - tail];
  if (oldCount === 0 && newCount === 0) return [];
  return [{ oldStart: head + (oldCount === 0 ? 0 : 1), oldCount, newStart: head + (newCount === 0 ? 0 : 1), newCount }];
}
