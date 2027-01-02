/** The middle of an odd number of timings. */
export const median = (times) => times.toSorted((a, b) => a - b)[times.length >> 1];
