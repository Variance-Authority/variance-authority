// compass: variance-authority.adjudication

import { clearRegions, isolateRegions, type ChangeMask, type DiffRegion, type Isolation } from '@variance-authority/core/attribute';
import { fingerprintOfMask } from '@variance-authority/core/judge';
import type { CompareInputs } from './observation.js';

export interface ByShape {
  readonly found: Isolation;
  /** The regions no rule names, each with its fingerprint. */
  readonly kept: readonly { readonly region: DiffRegion; readonly fingerprint: string }[];
  /** The regions a rule names, each with the rule. */
  readonly absorbed: readonly { readonly region: DiffRegion; readonly rule: string }[];
}

/** A mask's regions, divided by whether the project ignores a region of that shape. */
export function byShape(mask: ChangeMask, { cell, limit, ignoreShapes = {} }: CompareInputs): ByShape {
  const found = isolateRegions(mask, {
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
  return { found, kept, absorbed };
}

/** The mask without the regions the project ignores by shape. */
export function withoutShapes(mask: ChangeMask, options: CompareInputs): ChangeMask {
  if (options.ignoreShapes === undefined) return mask;
  const { absorbed } = byShape(mask, options);
  return clearRegions(mask, absorbed.map(({ region }) => region), options.cell);
}
