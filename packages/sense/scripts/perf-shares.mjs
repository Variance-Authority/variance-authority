/**
 * The kernel functions that hold the most of a Linux `perf script`.
 *
 * A sample is a line naming its thread, then one indented line a frame, leaf
 * first: an address, a symbol with its offset, and its object in parentheses,
 * `[kernel.kallsyms]` for the kernel. A folded stack is root first, a kernel
 * frame marked `_[k]`.
 */

/** The mark a folded kernel frame carries. */
export const KERNEL = '_[k]';

/**
 * Fold `perf script -F comm,ip,sym,dso` into stacks and their sample counts.
 *
 * @param {AsyncIterable<string> | Iterable<string>} lines the script, line by line
 * @returns {Promise<Map<string, number>>}
 */
export async function foldStacks(lines) {
  const stacks = new Map();
  let comm;
  let frames = [];
  const close = () => {
    if (comm !== undefined && frames.length > 0) {
      const key = [comm, ...frames.reverse()].join(';');
      stacks.set(key, (stacks.get(key) ?? 0) + 1);
    }
    comm = undefined;
    frames = [];
  };
  for await (const line of lines) {
    if (line.trim() === '') {
      close();
    } else if (!/^\s/u.test(line)) {
      close();
      comm = line.trim().replaceAll(/\s+/gu, '_');
    } else {
      const frame = /^\s*[0-9a-f]+\s+(.+?)\s+\((.*)\)\s*$/u.exec(line);
      if (frame === null) continue;
      const symbol = frame[1].replace(/\+0x[0-9a-f]+$/u, '');
      frames.push(frame[2].includes('kernel') ? `${symbol}${KERNEL}` : symbol);
    }
  }
  close();
  return stacks;
}

/**
 * Of every sample, how many end in the kernel, how many end in each kernel
 * function (self), and how many pass through it, counted once per stack
 * (inclusive).
 *
 * @param {Map<string, number>} stacks folded stacks and their counts
 * @returns {{ total: number, kernel: number, self: Map<string, number>, inclusive: Map<string, number> }}
 */
export function kernelShares(stacks) {
  let total = 0;
  let kernel = 0;
  const self = new Map();
  const inclusive = new Map();
  const bare = (frame) => frame.slice(0, -KERNEL.length);
  for (const [stack, count] of stacks) {
    total += count;
    const frames = stack.split(';');
    const leaf = frames[frames.length - 1];
    if (leaf.endsWith(KERNEL)) {
      kernel += count;
      self.set(bare(leaf), (self.get(bare(leaf)) ?? 0) + count);
    }
    for (const frame of new Set(frames.filter((frame) => frame.endsWith(KERNEL)))) {
      inclusive.set(bare(frame), (inclusive.get(bare(frame)) ?? 0) + count);
    }
  }
  return { total, kernel, self, inclusive };
}
