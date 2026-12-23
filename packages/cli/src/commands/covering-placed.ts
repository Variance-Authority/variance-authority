// compass: variance-authority.reach
/**
 * The record of one file as the text asked about holds it: each region where
 * `placeRegions` puts it. A question about the file, a line or a function of it
 * is read from this one, so no two forms of a question put a line in different
 * regions.
 */

import type { CoveringOptions, ExecutionBlock, ExecutionIndex, ExecutionModule } from '@variance-authority/sense/execution';
import { placedModule, placeRegions, type PlacedRegions, type Placement } from '@variance-authority/sense/change';

/** A file's record in the held text's lines. */
export interface PlacedRecord {
  /** Where each recorded region stands. */
  readonly regions: PlacedRegions['regions'];
  /** The held lines not known to be any region's now, ascending: of every region, or of those `asked`. */
  readonly unsure: (asked?: (block: ExecutionBlock) => boolean) => readonly number[];
  /** The recorded file with its regions there; one with no known lines is not in it. */
  readonly module: ExecutionModule;
  /** `index` with the file read as {@link PlacedRecord.module}. */
  readonly within: (index: ExecutionIndex) => ExecutionIndex;
  /** `options` naming who loaded a placed region as they name who loaded the recorded one. */
  readonly reading: <Options extends Pick<CoveringOptions, 'loadedIn'>>(options: Options) => Options;
}

/** What tells one recorded region of a file from another. */
export const blockKey = ({ kind, name, path, startLine, endLine }: Pick<ExecutionBlock, 'kind' | 'name' | 'path' | 'startLine' | 'endLine'>): string =>
  `${kind}\0${name}\0${path}\0${startLine}\0${endLine}`;

/** `recorded` placed by `placement`. */
export function placedRecord(recorded: ExecutionModule, placement: Placement): PlacedRecord {
  const { regions, unsure } = placeRegions(recorded, placement);
  const module = placedModule(recorded, regions);
  const lines = new Map([...regions].map(([block, { lines: own }]) => [blockKey(block), own]));
  // The index before `--where` holds the same regions with more cases in each.
  const stood = (block: ExecutionBlock): readonly ExecutionBlock[] => {
    const own = lines.get(blockKey(block));
    return own === undefined ? [] : [{ ...block, startLine: own.startLine, endLine: own.endLine }];
  };
  return {
    regions,
    unsure: (asked = () => true) => [...new Set([...unsure].flatMap(([block, held]) => (asked(block) ? held : [])))].sort((left, right) => left - right),
    module,
    within: (index) => ({ ...index, modules: index.modules.map((each) => (each.file === module.file ? { ...each, blocks: each.blocks.flatMap(stood) } : each)) }),
    reading: (options) => {
      const { loadedIn } = options;
      if (loadedIn === undefined) return options;
      const was = new Map(recorded.blocks.filter((block) => regions.get(block)?.lines !== undefined).map((block, at) => [blockKey(module.blocks[at]!), block]));
      return { ...options, loadedIn: (block: ExecutionBlock) => loadedIn(was.get(blockKey(block))!) };
    },
  };
}
