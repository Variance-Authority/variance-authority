export function fields(): readonly string[] {
  const table: readonly (readonly [string, number])[] = [
    ['first', 1],
    ['second', 2],
  ];
  return table.map(([name, width]) => name.padEnd(width));
}
