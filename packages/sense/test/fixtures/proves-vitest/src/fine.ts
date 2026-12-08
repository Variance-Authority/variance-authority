export function settings() { return { limits: { max: 2 } }; }
export function cap(n: number): number { return Math.min(n, settings().limits.max); }
export function admit(cut: number, cheap: boolean): boolean { return cut === 0 && cheap; }
export async function later(ok: boolean, get: () => Promise<boolean>): Promise<boolean> { return ok && (await get()); }
