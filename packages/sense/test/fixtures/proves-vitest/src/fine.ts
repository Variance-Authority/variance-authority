export function settings() { return { limits: { max: 2 } }; }
export function cap(n: number): number { return Math.min(n, settings().limits.max); }
export function admit(cut: number, cheap: boolean): boolean { return cut === 0 && cheap; }
export async function later(ok: boolean, get: () => Promise<boolean>): Promise<boolean> { return ok && (await get()); }
export function binding(pass: boolean): boolean | string {
  // eslint-disable-next-line no-eval -- The fixed expression observes whether the runner introduced a binding.
  return pass && (eval as typeof eval)("typeof _ref");
}
