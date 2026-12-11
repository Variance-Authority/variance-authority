export function price(n: number): number { return n + 1; }
export function total(n: number): number { return n + 2; }
export function tell(done: () => void): void { setTimeout(done, 1); }
export function stray(n: number): number { return n + 3; }
export function drift(n: number): number { return n + 4; }
export function unread(n: number): number { return n + 5; }
export async function later(n: number): Promise<number> { return new Promise((wake) => { setTimeout(wake, 1, n + 6); }); }
export function told(n: number): number { return n + 7; }
