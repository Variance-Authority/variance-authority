/** The middle of a list of numbers; of an even count, the higher of the two. */
export const median = (values) => values.toSorted((a, b) => a - b)[values.length >> 1];
