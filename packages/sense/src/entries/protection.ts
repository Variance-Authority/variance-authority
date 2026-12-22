/**
 * `@variance-authority/sense/protection` — how strongly a suite protects a region,
 * and how far that question goes before it stops.
 */

// compass: variance-authority.reach

export type { ExtremeRefusal, ExtremeRegion } from '../janus/extreme.js';
export { EXTREME, type ExtremePolicy, type Stop } from '../janus/extreme-policy.js';
export { keptStrength, type KeptBreak, type KeptStrength } from '../janus/kept.js';
export { protectionOf, type Protection, type ProtectionAsk } from '../janus/protection.js';
