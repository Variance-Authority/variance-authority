// A wait a test awaits: with its timer's start broken, the promise never settles, though the process goes on.
export function settle(done: () => void): void {
  setTimeout(done, 1);
}
export function twice(n: number): number { return n * 2; }
