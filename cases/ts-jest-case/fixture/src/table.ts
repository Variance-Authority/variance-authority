export function fields(): readonly string[] {
  const table: readonly (readonly [string, number])[] = [
    ['first', 1],
    ['second', 2],
  ];
  return table.map(([name, width]) => name.padEnd(width));
}

/** Its return type is the tuple type written for the array, so a test reads it by position. */
export function sized(count: number) {
  return [count > 0, 'many'] as const;
}

export function twice(count: number) {
  return count * 2;
}
