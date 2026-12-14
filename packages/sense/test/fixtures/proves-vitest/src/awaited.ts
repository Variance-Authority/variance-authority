// A wait a test awaits inside an assertion: with its timer's start broken, the assertion never settles.
export function settle(done: () => void): void {
  setTimeout(done, 1);
}
