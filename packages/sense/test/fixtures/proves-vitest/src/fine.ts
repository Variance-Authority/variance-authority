export function settings() { return { limits: { max: 2 } }; }
export function cap(n: number): number { return Math.min(n, settings().limits.max); }
export function admit(cut: number, cheap: boolean): boolean { return cut === 0 && cheap; }
