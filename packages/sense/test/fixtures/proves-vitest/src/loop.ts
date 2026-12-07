// A step a test loops on until it reaches its end: broken to return nothing, the loop never ends.
export function step(n: number): number { return n + 1; }
export function label(n: number): string { return `#${n}`; }
