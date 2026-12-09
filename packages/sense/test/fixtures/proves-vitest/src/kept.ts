import { refuse } from './guard.js';

export function kept(n: number): number { return n > 0 ? n : refuse(n); }
