// compass: variance-authority.reach.story
/**
 * Stories: the order one case went through the code, taped under
 * `VARIANCE_AUTHORITY_STORY`, read back as a route, and compared reading
 * against reading.
 */

export { askedForStories, storyDirectories, storyDirectory } from './directory.js';
export { STORY_VARIABLE } from './asked.js';
export { foldSteps, PERIOD, type Step } from './fold.js';
export { recordedStatements, type Declaration, type RecordedExplanation, type Statement } from './explain.js';
export { armWords, lines, MOVED, movedHeading, movedText, NOTHING_SEPARATES, ONLY_PASSED, ONLY_THREW, regionText, SINGLE, unsteadyText } from './outcome-text.js';
export { compareOutcomes, recordedReadings, type Charge, type Moved, type OutcomeComparison, type OutcomeRegion, type RecordedCase } from './outcomes.js';
export { compareReadings, type Comparison, type Moment, type Only, type Order, type PlaceDifference, type Side, type SideSummary } from './compare.js';
export { drawRoute, drawToldRoute, listStories, readRoute, toldModules, type Arm, type Place, type Route, type Stop, type StoryEntry, type Untaken } from './read.js';
export type { Region } from './story-regions.js';
export { pageStories, storyPageSource, type PageStories, type StoryCase } from './page.js';
export { PAGE_STORY, type PageStory } from './page-story.js';
export { numbered, through, window, type Gap, type Line } from './view.js';
export { BUDGET, drawings, pick, type Drawing, type Through } from './levels.js';
export { armStarts, drawingText, gapText, routeText, SAID, saidText, spanText, unnotedText, unresolvedText, untapedText, type Starts } from './text.js';
export { readRepeats, type RepeatedRounds } from './repeats.js';
export { readAmplifiers, type Amplified, type AmplifiedCase, type AmplifiedName, type AmplifiedTest, type Amplifier, type Amplifiers } from './amplifiers.js';
export { readGrowth, type CallAtLength, type Growth, type Grown } from './growth.js';
export type { Sized, SizedRegion, Unsized } from './sized.js';
export { toldSpan, type Extent, type Span, type Timing } from './times.js';
export { pageChanges, type PageChange, type PageSearch } from './changes.js';
