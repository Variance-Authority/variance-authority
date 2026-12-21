// compass: variance-authority.reach
import { recentFixes } from '@variance-authority/sense/checkout';
import { sourceIndexPath } from '@variance-authority/sense/source-index';
import { rootConfig } from '@variance-authority/sense/record-location';
import { fail, object, type ParseOptions } from './config-values.js';

const COLOURS = ['critical', 'standard', 'flexible'] as const;
type Colour = (typeof COLOURS)[number];

function isColour(value: unknown): value is Colour {
  return COLOURS.some((colour) => colour === value);
}

function pattern(value: unknown, field: string, options: ParseOptions): string {
  if (typeof value !== 'string' || value.length === 0 || value.startsWith('/') || value.split('/').includes('..')) {
    fail(field, 'must be a non-empty glob from the repository root', options);
  }
  return value;
}

/** Read one declaration for both config validation and the scoped command. */
export function parseGrowPolicy(value: unknown, options: ParseOptions) {
  const grow = object(value, 'grow', ['slices', 'support'], options);
  const slices = grow['slices'] === undefined ? [] : grow['slices'];
  if (!Array.isArray(slices)) fail('grow.slices', 'must be an array of glob and colour rules', options);
  const support = grow['support'] === undefined ? [] : grow['support'];
  if (!Array.isArray(support)) fail('grow.support', 'must be an array of globs', options);
  return {
    slices: slices.map((value: unknown, at) => {
      const field = 'grow.slices.' + at;
      const rule = object(value, field, ['glob', 'colour'], options);
      const colour = rule['colour'];
      if (!isColour(colour)) fail(field + '.colour', 'must be critical, standard or flexible', options);
      return { glob: pattern(rule['glob'], field + '.glob', options), colour };
    }),
    support: support.map((glob: unknown, at) => pattern(glob, 'grow.support.' + at, options)),
  };
}

export function growPolicy(root: string) {
  const config = rootConfig(root);
  const declarations = config === undefined || config.value['grow'] === undefined
    ? { slices: [], support: [] }
    : parseGrowPolicy(config.value['grow'], { source: config.file, baseDir: root });
  const after = new Date();
  after.setUTCDate(after.getUTCDate() - 14);
  let fixed: ReturnType<typeof recentFixes> | undefined;
  try {
    fixed = recentFixes(root, after.toISOString().slice(0, 10));
  } catch {
    // A Git history the checkout cannot read supplies no criticality evidence.
  }
  return { ...declarations, root, index: sourceIndexPath(root), fixed: fixed?.files ?? [], historyComplete: fixed?.complete ?? false };
}
