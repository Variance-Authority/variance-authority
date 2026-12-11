export function setUp(): boolean { return true; }
// Run as the module loads, as by the test file.
export const LOADED = setUp();
