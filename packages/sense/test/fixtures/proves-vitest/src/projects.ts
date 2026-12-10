export function rate(): number { return 7; }
export function unread(): number { return 8; }
export function setUp(): boolean { return true; }
// Run as the module loads, so each break of them gets a run of its own.
export const LOADED = [rate(), unread(), setUp()];
