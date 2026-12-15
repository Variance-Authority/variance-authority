// A module that keeps what each call left: a case that calls it again sees every earlier attempt's calls.
const seen: number[] = [];
export function remember(n: number): number { seen.push(n); return seen.length; }
export function twice(n: number): number { return n * 2; }
