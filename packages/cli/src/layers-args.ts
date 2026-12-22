import { resolve } from 'node:path';
import type { ImportCut } from '@variance-authority/sense/code-map';
import { noPositionals, type Flags } from './args.js';
import { OperatorError } from './exit.js';

export type LayersFormat = 'text' | 'markdown' | 'json';

export interface ParsedLayers {
  readonly command: 'layers';
  /** A source index kept at the base, with its code map beside it. */
  readonly against?: string;
  readonly roots?: readonly string[];
  /** Imports to answer without. */
  readonly without?: readonly ImportCut[];
  /** Files and folders to answer for as if they were in another package. */
  readonly moving?: { readonly paths: readonly string[]; readonly to: string };
  readonly root: string;
  readonly format: LayersFormat;
}

/** `<importer>:<imported>`, each end a package name or a file's path from the root. */
function cut(value: string): ImportCut {
  const ends = value.split(':');
  if (ends.length !== 2 || ends.some((end) => end.trim() === '')) {
    throw new OperatorError(`--without takes \`<importer>:<imported>\`, each a package name or a file's path, not \`${value}\`.`);
  }
  return { from: ends[0]!, to: ends[1]! };
}

export function parseLayersArgs(flags: Flags): ParsedLayers {
  noPositionals(flags.positionals, 'layers');
  const format = flags.values.get('--format') ?? 'text';
  if (format !== 'text' && format !== 'markdown' && format !== 'json') {
    throw new OperatorError(`--format must be text, markdown or json, not \`${format}\``);
  }
  const against = flags.values.get('--against');
  if (against === '') throw new OperatorError('`--against` takes the path of a source index kept at the base.');
  const roots = [...new Set(flags.repeated.get('--package') ?? [])];
  if (roots.some((root) => root.trim() === '')) throw new OperatorError('--package takes a non-empty exact package name.');
  if (roots.length > 0 && against !== undefined) throw new OperatorError('--package cannot be combined with --against.');
  const without = [...new Set(flags.repeated.get('--without') ?? [])].map(cut);
  if (without.length > 0 && (against !== undefined || roots.length > 0)) throw new OperatorError('--without cannot be combined with --against or --package.');
  if (without.length > 0 && format === 'markdown') throw new OperatorError('--without answers in text or json.');
  const paths = [...new Set(flags.repeated.get('--move') ?? [])];
  const to = flags.values.get('--to');
  if (paths.length > 0 !== (to !== undefined) || paths.some((path) => path.trim() === '') || to?.trim() === '') {
    throw new OperatorError('--move and --to are given together: the files or folders to move, and the package to move them to.');
  }
  if (paths.length > 0 && (against !== undefined || roots.length > 0 || without.length > 0)) throw new OperatorError('--move cannot be combined with --against, --without or --package.');
  if (paths.length > 0 && format === 'markdown') throw new OperatorError('--move answers in text or json.');
  return {
    command: 'layers',
    ...(against === undefined ? {} : { against: resolve(against) }),
    ...(roots.length === 0 ? {} : { roots }),
    ...(without.length === 0 ? {} : { without }),
    ...(to === undefined ? {} : { moving: { paths, to } }),
    root: resolve(flags.values.get('--root') ?? process.cwd()),
    format,
  };
}
