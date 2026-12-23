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
  /** `options` naming who loaded a region of {@link PlacedRecord.within} as they name who loaded the recorded one. */
  readonly reading: <Options extends Pick<CoveringOptions, 'loadedIn'>>(options: Options) => Options;
}

/** A placed region holding the recorded one it is, for what only the record answers of it: a field, so a reader's copy of the region keeps it. */
interface PlacedBlock extends ExecutionBlock {
  readonly was: ExecutionBlock;
}

/** `recorded` placed by `placement`. */
export function placedRecord(recorded: ExecutionModule, placement: Placement): PlacedRecord {
  const { regions, unsure } = placeRegions(recorded, placement);
  const module = placedModule(recorded, regions);
  // The index before `--where` holds the same regions in the same order, with more cases in each, so a region is found by
  // its place there: two callbacks on one line share a kind, a name and lines.
  const stood = (block: ExecutionBlock, at: number): readonly PlacedBlock[] => {
    const own = regions.get(recorded.blocks[at]!)?.lines;
    return own === undefined ? [] : [{ ...block, startLine: own.startLine, endLine: own.endLine, was: block }];
  };
  return {
    regions,
    unsure: (asked = () => true) => [...new Set([...unsure].flatMap(([block, held]) => (asked(block) ? held : [])))].sort((left, right) => left - right),
    module,
    within: (index) => ({ ...index, modules: index.modules.map((each) => (each.file === module.file ? { ...each, blocks: each.blocks.flatMap(stood) } : each)) }),
    reading: (options) => {
      const { loadedIn } = options;
      return loadedIn === undefined ? options : { ...options, loadedIn: (block: ExecutionBlock) => loadedIn((block as PlacedBlock).was) };
    },
  };
}
