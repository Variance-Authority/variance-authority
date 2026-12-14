/** Where each line of a text starts, and which line an offset falls on. */

/** Which line an offset falls on, zero-based, by bisecting the line starts. */
export function lineOfStart(starts: readonly number[], offset: number): number {
  let low = 0;
  let high = starts.length - 1;
  while (low < high) {
    const mid = (low + high + 1) >> 1;
    if ((starts[mid] ?? 0) <= offset) low = mid;
    else high = mid - 1;
  }
  return low;
}

/** The offset each line of `code` starts at, the first line's 0 included. */
export function lineStarts(code: string): readonly number[] {
  const starts = [0];
  for (let index = 0; index < code.length; index += 1) {
    if (code.charCodeAt(index) === 10) starts.push(index + 1);
  }
  return starts;
}
