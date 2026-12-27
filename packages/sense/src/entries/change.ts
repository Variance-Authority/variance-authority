/**
 * `@variance-authority/sense/change` — a diff as lines and regions, placed in the text
 * a record was made from.
 */

// compass: variance-authority.reach

export {
  changeOfDiff, changeOfFiles, changeOfPaths, ignoredChange, withWholeFiles, type Change,
} from '../test-selection/change.js';
export { changedLines, type LineRange } from '../test-selection/diff-lines.js';
export { hunksOf } from '../test-selection/patch.js';
export {
  ranOver, readsTheSnapshot, type HeldNames, type NotHeld, type RanOver, type RanOverEvidence,
} from '../test-selection/place-text.js';
export {
  changeInRecord, changeReadOf, hunksByFile, placeAcross, placeInText, placeInTexts, writtenOf, type ChangeRead,
  type HeldLines, type Hunk, type Placement,
} from '../test-selection/placed.js';
export { placeRegions, type PlacedRegions } from '../test-selection/placed-regions.js';
export { readingLines, withEveryReading } from '../test-selection/reading-lines.js';
export type { FileReading } from '../test-selection/reading.js';
export { blobsAt, readBlobsAt, readTextsAt, textAtRecording, textsAt } from '../test-selection/recorded-text.js';
export { diffTexts } from '../test-selection/text-diff.js';
export { editsBetween, regionTouched, type Edit, type TextNames } from '../test-selection/region-edit.js';
