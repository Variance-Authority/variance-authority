export function rate(): number { return 7; }
export function unread(): number { return 8; }
export function setUp(): boolean { return true; }
export function fee(): number { return 9; }
// Run as the module loads, so each break of these three gets a run of its own.
export const LOADED = [rate(), unread(), setUp()];
