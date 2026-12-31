export class Failure extends Error {
  constructor(
    readonly where: string,
    readonly line: number,
  ) {
    super(`${where}:${line}`);
  }
}

export function failureOf(where: string): new () => { readonly at: string } {
  class Placed {
    constructor(readonly at: string = where) {}
  }
  return Placed;
}

export const isFailure = (value: unknown): boolean => value instanceof Failure;
