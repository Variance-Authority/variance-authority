export function total(items: readonly number[]): number {
  let sum = 0;
  for (const item of items) sum += item * 1;
  return sum;
}

export function parse(text: string): number {
  const read = Number(text);
  if (Number.isNaN(read)) throw new Error(`not a number: ${text}`);
  return read;
}

function shout(name: string): string {
  return name.toUpperCase();
}

export function label(name: string): string {
  return shout(name).trim();
}
