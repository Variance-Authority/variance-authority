// compass: variance-authority.adjudication

import { separateRegions, type ChangeMask, type DiffRegion, type Isolation } from '@variance-authority/core/attribute';
import { fingerprintOfMask } from '@variance-authority/core/judge';
import type { CompareInputs } from './observation.js';

export interface ByShape {
  readonly found: Isolation;
  /** The regions no rule names, each with its fingerprint. */
  readonly kept: readonly { readonly region: DiffRegion; readonly fingerprint: string }[];
  /** The regions a rule names, each with the rule. */
  readonly absorbed: readonly { readonly region: DiffRegion; readonly rule: string }[];
  /** The mask without the absorbed regions, built when asked for. */
  readonly outstanding: () => ChangeMask;
}

/** A mask's regions, divided by whether the project ignores a region of that shape. */
export function byShape(mask: ChangeMask, { cell, limit, ignoreShapes = {} }: CompareInputs): ByShape {
  const { found, without } = separateRegions(mask, {
    ...(cell === undefined ? {} : { cell }),
    ...(limit === undefined ? {} : { limit }),
  });
  const kept: { region: DiffRegion; fingerprint: string }[] = [];
  const absorbed: { region: DiffRegion; rule: string }[] = [];
  for (const region of found.regions) {
    const fingerprint = fingerprintOfMask(mask, region);
    const rule = ignoreShapes[fingerprint];
    if (rule === undefined) kept.push({ region, fingerprint });
    else absorbed.push({ region, rule });
  }
  return { found, kept, absorbed, outstanding: () => without(absorbed.map(({ region }) => region)) };
}
