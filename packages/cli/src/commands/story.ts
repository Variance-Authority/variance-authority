/**
 * The route one case took through the code, for one test: *where does this case
 * go, and in what order* — `covering` asks the other way round. It reads the
 * story a run writes under `VARIANCE_AUTHORITY_STORY=1` and prints a route
 * through declarations, drawn at the finest level that fits and narrowed a part at a time,
 * by the reading `@variance-authority/sense/story` holds. `--compare` sets readings
 * against each other (`story-compare.ts`), two labels for every case when none is
 * named (`story-compare-run.ts`), or, with no story taped, the
 * record's (`story-outcomes.ts`); a case with no story taped is explained from
 * the record (`story-explain.ts`). Which runner writes the story is not its
 * business: any runner with the seam installed does.
 */

import {
  answerStory,
  listStories,
  readAmplifiers,
  readGrowth,
  STORY_VARIABLE,
  type Comparison,
  type Amplifiers,
  type Growth,
  type StoryAsked,
  type StoryEntry,
} from '@variance-authority/sense/story';
import { checkoutFile } from '../checkout-file.js';
import { OperatorError } from '../exit.js';
import type { ParsedStory, StoryZoom } from '../story-args.js';
import { compareCases, compareStory, formatComparison, labelled, type ComparedCase } from './story-compare.js';
import { compareRun, formatRun, type ComparedRun } from './story-compare-run.js';
import { amplifiersJson, amplifiersText } from './story-amplifiers.js';
import { SHOWN } from './story-rows.js';
import { growthJson, growthText } from './story-growth.js';
import { explainedCase, formatExplained, type Explained } from './story-explain.js';
import { formatOutcomes, recordedOutcomes, type RecordedOutcomes } from './story-outcomes.js';
import { newestOfEach, storiesText } from './story-list.js';

/** One route and how much of it to read, sides compared, or the stories to choose from when the flags name more than one case. */
export type StoryAnswer =
  /** One story, told by the addon in the format asked for: the route is never a JavaScript list. */
  | { readonly told: Omit<StoryAsked, 'json'> }
  | { readonly comparison: Comparison; readonly cases?: readonly ComparedCase[] }
  | { readonly run: ComparedRun }
  | RecordedOutcomes
  | { readonly explained: Explained }
  | { readonly growth: Growth }
  | { readonly amplifiers: Amplifiers }
  | { readonly stories: readonly StoryEntry[] };

/** The story the flags name, read as a route; every candidate when they name several. */
export async function story(parsed: ParsedStory): Promise<StoryAnswer> {
  const file = parsed.file === undefined ? undefined : checkoutFile(parsed.root, parsed.file);
  const zoom = parsed.zoom !== undefined && 'in' in parsed.zoom ? { in: checkoutFile(parsed.root, parsed.zoom.in) } : parsed.zoom;
  const all = listStories(parsed.root);
  const { compare } = parsed;
  const recorded = compare === 'outcome' ? recordedOutcomes(parsed.root, all, parsed.name, file) : undefined;
  if (recorded !== undefined) return recorded;
  // The record keeps one run of a case, under no project, so a project asked for is a story's to tell.
  const plain = compare === undefined && parsed.zoom === undefined && parsed.growth === undefined && parsed.amplifiers === undefined && parsed.label === undefined && parsed.project === undefined;
  const explained = plain ? await explainedCase(parsed.root, all, parsed.name, file) : undefined;
  if (explained !== undefined) return explained;
  if (all.length === 0) {
    throw new OperatorError(
      `no story in this checkout: run the test you are looking into with ${STORY_VARIABLE}=1, named by its file and the runner's own test-name filter, since every test the run runs writes one`,
    );
  }
  if (typeof compare === 'object' && 'cases' in compare) {
    return compareCases(parsed.root, all, compare.cases, { file, project: parsed.project, label: parsed.label });
  }
  const matching = all.filter(
    (entry) =>
      (file === undefined || entry.file === file)
      && (parsed.name === undefined || entry.name === parsed.name)
      && (parsed.project === undefined || entry.project === parsed.project)
      && (parsed.label === undefined || labelled(entry) === parsed.label),
  );
  if (matching.length === 0) {
    const asked = [
      parsed.file && `--file ${parsed.file}`, parsed.name && `--name ${parsed.name}`,
      parsed.project && `--project ${parsed.project}`, parsed.label && `--label ${parsed.label}`,
    ].filter(Boolean);
    throw new OperatorError(`no story is written for ${asked.join(' and ')}; ${all.length} ${all.length === 1 ? 'is' : 'are'} written here, and \`variance story\` alone lists them`);
  }
  // Labels are what a run is recorded under, so with no case named they compare every case, however many there are.
  if (parsed.name === undefined && typeof compare === 'object') return { run: compareRun(parsed.root, matching, compare.labels) };
  const cases = newestOfEach(matching);
  if (parsed.growth === true) return { growth: readGrowth(parsed.root, cases) };
  if (parsed.amplifiers !== undefined) return { amplifiers: readAmplifiers(parsed.root, cases, SHOWN) };
  if (cases.length > 1) return { stories: matching };
  const compared = compare === undefined ? undefined : compareStory(parsed.root, matching, compare);
  if (compared !== undefined && !('alone' in compared)) return { comparison: compared };
  const newest = compared?.alone ?? matching[0]!;
  const reading = {
    of: matching.length,
    ...(newest.label === undefined ? {} : { label: newest.label }),
    ...(newest.written === undefined ? {} : { written: newest.written }),
    ...(compared === undefined ? {} : { unmatched: compared.unmatched }),
  };
  const asked = zoom === undefined ? {} : 'in' in zoom ? { inFile: zoom.in } : zoom;
  return { told: { path: newest.path, root: parsed.root, reading, ...asked } };
}

export function formatStory(answer: StoryAnswer, format: 'text' | 'json'): string {
  if ('comparison' in answer) return formatComparison(answer.comparison, format, answer.cases);
  if ('run' in answer) return formatRun(answer.run, format);
  if ('outcomes' in answer) return formatOutcomes(answer.outcomes, format);
  if ('explained' in answer) return formatExplained(answer.explained, format);
  if ('growth' in answer) return format === 'json' ? `${JSON.stringify({ growth: growthJson(answer.growth) }, null, 2)}\n` : `${growthText(answer.growth).join('\n')}\n`;
  if ('amplifiers' in answer) return format === 'json' ? `${JSON.stringify({ amplifiers: amplifiersJson(answer.amplifiers) }, null, 2)}\n` : `${amplifiersText(answer.amplifiers).join('\n')}\n`;
  if ('stories' in answer) return storiesText(answer.stories, format);
  const answered = answerStory({ ...answer.told, json: format === 'json' });
  if ('refused' in answered) throw new OperatorError(answered.refused);
  return answered.text;
}
