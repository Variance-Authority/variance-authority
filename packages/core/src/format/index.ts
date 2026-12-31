/**
 * `@variance-authority/core/format` — what a subject *is*, as a value.
 *
 * The shapes every other group reads and none of them may redefine: a raw
 * capture as a collector hands it over, the normalized snapshot it becomes, the
 * document a renderer paints, the identity that addresses the result, the
 * hashing that makes any of it comparable, and the frames of a captured stack.
 *
 * A consumer writing their own collector needs exactly this and nothing else.
 * That is the entrypoint's reason to exist: the format is a contract other people
 * implement, and implementing it should not require reading the rules that
 * interpret it or the verdicts drawn from it.
 */

// compass: variance-authority.normalization

export type { CanonicalValue } from './canonical.js';
export { canonicalize, canonicalNumber } from './canonical.js';

export type { CapturedValue, ShapeValueOptions, ValueShaping } from './value.js';
export { shapeValue, pointerShape, pointerToken, DROPPED, VALUE_RECIPE } from './value.js';

export type { Digest } from './hash.js';
export { digestString, digestBytes, digestValue, digestCombine, digestOfSha256, fileNameFor, digestFileName, digestOfFileName } from './hash.js';

export type { AccessibilitySnapshot } from './accessibility.js';
export { accessibilitySnapshot } from './accessibility.js';

export type { ObservationProfile, ProfileId } from './profile.js';
export { JSDOM_PROFILE, CHROMIUM_PROFILE, profileById, tierOfProfile } from './profile.js';

export { assetUrl, pageOrigin, withoutOrigin } from './origin.js';

export type { ArrivalFinding, ArrivalReading, ArrivalWait } from './arrival.js';
export { arrivalReason, arrivalRefusal, awaitArrival, DEFAULT_ARRIVAL_TIMEOUT_MS } from './arrival.js';

export type { SuspenseFinding, WaitingSuspense } from './suspense.js';
export { suspenseReason } from './suspense.js';

export { navigationNote } from './navigation.js';

export type { Tier } from './tier.js';
export { tierReaches } from './tier.js';

export type {
  EnvironmentInputs,
  EnvironmentKey,
  EnvironmentDelta,
  EnvironmentField,
  PageRegion,
  Viewport,
} from './environment.js';
export { environmentKey, diffEnvironments } from './environment.js';

export {
  INTERVENTIONS,
  SEMANTIC_RECIPE,
  COLLECT_RECIPE,
  DEFAULT_STABILIZE,
  LAYOUT_RECIPE,
  RASTER_RECIPE,
  holdAnimations,
  pinAnimations,
  hideCaret,
  hideScrollbars,
  hidePresentationalImages,
  forTier,
  conflicts,
  interventionById,
  recipeOf,
  recipeToDrive,
  recipeCss,
  recipeScreenshot,
  recipeDigest,
  settleRecipe,
  describeRecipe,
} from './stabilize.js';
export { waitForFonts, waitForImages } from './waits.js';
export type { Recipe } from './stabilize.js';
export type { Intervention, Trick, ScreenshotOptions, SettleTarget } from './intervention.js';
export type { Step, StepClock, StepTotal } from './steps.js';
export { stepClock, timeOn, totalsOf } from './steps.js';

export { DEFAULT_NOW, driveBeforeLoad, driveBeforeRead, featuresOf, forDriver } from './drive.js';
export type { DriverState, DriverTarget, MotionPreference } from './intervention.js';

export type { Provenance, OwnerFrame, SourceLocation, StackFrame } from './provenance.js';
export { propsDigest, heldDigest, jsxSourceOf, relativizeSource, vueComponentName, JSX_SOURCE } from './provenance.js';
export { parentOf } from './parent.js';
export { isVendorPath, parseStackFrames } from './stack-frames.js';
export type { Holding, HeldCell, HeldValue } from './holding.js';
export type { Wiring } from './wiring.js';
export { keyedByPosition } from './wiring.js';

export type {
  RawCapture,
  RawNode,
  RawAria,
  MatchedRule,
  Declaration,
  Rect,
  SubjectRef,
  Diagnostic,
} from './capture.js';
export { intersectionArea, mergeDiagnostics } from './capture.js';

export type {
  SemanticSnapshot,
  SemanticNode,
  NodePath,
  StyleProvenanceEntry,
  IgnoreSite,
  ComponentHash,
} from './snapshot.js';
export { isRenderDocument, isSemanticSnapshot, isSubjectRef } from './shape.js';

export { blackBoxRefusal, documentDigest, identityDigest, occupiesPixels, pictured, picture } from './document.js';
export type {
  RenderDocument,
  RenderFrame,
  FrameElement,
  RenderResource,
  RenderIdentity,
  Raster,
  Pictured,
} from './document.js';
export { keepsSnapshot, PACKED_SNAPSHOT_HEADER } from './packed.js';
export type { PackedSnapshot } from './packed.js';
export { atWidth, realizes, widenedFrom } from './width.js';
export type { Widenable } from './width.js';
