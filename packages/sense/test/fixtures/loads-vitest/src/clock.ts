export function freeze(at: number): number {
  return at;
}

export class Clock {
  // An instance field waits for a construction.
  readonly started = freeze(0);
}
