/**
 * `@variance-authority/core/attribute` — from a position to a name to a file.
 *
 * The group that makes a difference actionable. Pixels cluster into regions,
 * regions join the box tree, the tree knows which component produced each node,
 * and the component resolves to a source location. The same machinery answers
 * "which component is not holding still" and "which subjects cover this
 * component".
 *
 * This is the answer to *"a pixel differ reports 1530 pixels changed"* — and the
 * reason it is a group rather than a function is that every step of the journey
 * is separately useful, and separately capable of refusing. `locateInstability`
 * will not name a component for a difference that is beneath the semantic tier;
 * `coverage` will not recommend deleting anything.
 */

export { locate } from './locate.js';
export type { Location, LocationStep } from './locate.js';

export { separateRegions, isolateRegions, subtractRegions, excludedBoxes, pixelBox } from './mask.js';
export type {
  ChangeMask,
  DiffRegion,
  ExcludedBox,
  Isolation,
  IsolationOptions,
  RegionChange,
  Subtraction,
} from './mask.js';

export { acceptedCovers } from './accepted.js';
export type { AcceptedDifference } from './accepted.js';

export { attributeRegions, rankRegions } from './region.js';
export type { AttributedRegion, AttributionOptions, RankedRegion } from './region.js';

export {
  resolveSource,
  formatSource,
  mergeSourceIndexes,
  overlaySourceIndex,
} from './source.js';
export type { SourceIndex, SourceRef, Resolution } from './source.js';

export { writerLocationOf } from './stack.js';
export type { StackFrame } from '../format/provenance.js';

export {
  parseSourceMap,
  originalPositionFor,
  sourceMappingUrlOf,
  inlineSourceMapOf,
} from './source-map.js';
export type { SourceMap, OriginalPosition } from './source-map.js';

export { createCallSiteResolver, locateProvenance, locateSites } from './call-site.js';
export type { CallSiteResolver, CallSiteStats, FetchModule, LocatableSite } from './call-site.js';

export { hashComponents, causesBetween, movedBands, movedBandsBetween, bandsBetween } from './component-hash.js';
export { UNATTRIBUTED } from './boundary.js';
export type { BandDigests, ComponentBands, ValueChange } from './component-hash.js';
export { withElements } from './elements.js';
export type { ElementChange } from './elements.js';
export type { ComponentHash } from '../format/snapshot.js';

export { componentInstances, attributed } from './instances.js';
export type { ComponentInstance } from './instances.js';

export { nodeClosures, sharedClosures } from './closure.js';
export type { ClosureSite, NodeClosure, SharedClosure, SharedClosureOptions, SubjectTree } from './closure.js';

export { composeSubjects } from './composition.js';
export type {
  Composition,
  ComponentEntry,
  Echo,
  PropsClass,
  Rendering,
  Site,
  SubjectComposition,
} from './composition.js';

export type { Divergence, DivergenceParting } from './divergence.js';

export { piecesOf } from './subject-pieces.js';
export type { Residue, SubjectPieces, SubjectShare } from './subject-pieces.js';

export { lexiconOf, lexiconOfValues, lexiconValuesOf, structureOf, withExamples, LEXICON_CAP } from './lexicon.js';
export { LANDMARK_CAP } from './landmark.js';
export type { Landmark } from './landmark.js';
export type { BoundaryRow, LexiconField, LexiconOptions, LexiconValues, SubjectLexicon } from './lexicon.js';

export { attributeMovement } from './movement.js';
export type { Attribution, Cause, Evidence, Moved, Movement } from './movement.js';

export { coverageOf, alsoCovering, summarizeCoverage } from './coverage.js';
export type { Coverage, ComponentCoverage, SubjectCoverage, SubjectValue } from './coverage.js';

export { locateInstability, summarizeInstability } from './instability.js';
export type {
  Instability,
  InstabilityBand,
  UnstableLocation,
  UnstableProperty,
} from './instability.js';
