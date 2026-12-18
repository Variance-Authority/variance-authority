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
  armStarts,
  BUDGET,
  drawingText,
  drawings,
  listStories,
  numbered,
  pick,
  readAmplifiers,
  readGrowth,
  readRepeats,
  readRoute,
  SAID,
  saidText,
  STORY_VARIABLE,
  through,
  unnotedText,
  unresolvedText,
  untapedText,
  window,
  type Comparison,
  type Drawing,
  type Gap,
  type Amplifiers,
  type Growth,
  type Line,
  type RepeatedRounds,
  type Route,
  type StoryEntry,
  type Through,
  type Untaken,
} from '@variance-authority/sense/story';
import { checkoutFile } from '../checkout-file.js';
import { OperatorError } from '../exit.js';
import { packageName, packageOf } from '../package-home.js';
import type { ParsedStory, StoryZoom } from '../story-args.js';
import { compareCases, compareStory, formatComparison, labelled, listed, type ComparedCase } from './story-compare.js';
import { compareRun, formatRun, type ComparedRun } from './story-compare-run.js';
import { amplifiersJson, amplifiersText } from './story-amplifiers.js';
import { SHOWN } from './story-rows.js';
import { growthJson, growthText } from './story-growth.js';
import { pageJson, pageText } from './story-page.js';
import { repeatsJson, repeatsText } from './story-repeats.js';
import { explainedCase, formatExplained, type Explained } from './story-explain.js';
import { formatOutcomes, recordedOutcomes, type RecordedOutcomes } from './story-outcomes.js';
import { newestOfEach, storiesText } from './story-list.js';

/** One route and how much of it to read, sides compared, or the stories to choose from when the flags name more than one case. */
export type StoryAnswer =
  | {
    readonly route: Route;
    readonly zoom?: Exclude<StoryZoom, { readonly repeats: true }>;
    /** The loops whose rounds did the same again, in place of the route, where `--repeats` asked for them. */
    readonly repeats?: readonly RepeatedRounds[];
    /** The package each file on the route and the test's own file is in, by its manifest; a file under none is absent. */
    readonly packages?: Readonly<Record<string, string>>;
    /** Which reading of the case this is, and how many are kept. */
    readonly reading?: {
      readonly of: number;
      readonly label?: string;
      readonly written?: number;
      /** Why `--compare` drew this reading alone: the side it names that holds none. */
      readonly unmatched?: string;
    };
  }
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
  const route = readRoute(parsed.root, newest.path);
  const packages: Record<string, string> = {};
  for (const file of [route.file, ...route.files]) {
    const home = packageOf(parsed.root, file);
    if (home !== undefined) packages[file] = packageName(parsed.root, home);
  }
  const reading = {
    of: matching.length,
    ...(newest.label === undefined ? {} : { label: newest.label }),
    ...(newest.written === undefined ? {} : { written: newest.written }),
    ...(compared === undefined ? {} : { unmatched: compared.unmatched }),
  };
  if (zoom !== undefined && 'repeats' in zoom) return { route, packages, reading, repeats: readRepeats(parsed.root, newest.path) };
  return { route, packages, reading, ...(zoom === undefined ? {} : { zoom }) };
}

/** The part of the route a zoom asks for, and the packages it opens. */
interface Part {
  readonly lines: readonly (Line | Gap)[];
  readonly open: ReadonlySet<string>;
  /** What `--in` or `--package` asked for, to say so when the case goes through none of it. */
  readonly asked?: string;
  /** Which steps the part keeps, said above them, so a step outside what was asked is not read as a filter ignored. */
  readonly kept?: string;
}

function partOf(lines: readonly Line[], zoom: Exclude<StoryZoom, { readonly page: string } | { readonly repeats: true }> | undefined, packageOf: (file: string) => string | undefined, own: string | undefined): Part {
  const open = new Set(own === undefined ? [] : [own]);
  if (zoom === undefined || 'whole' in zoom) return { lines, open };
  if ('in' in zoom || 'package' in zoom) {
    const inside = 'in' in zoom ? (file: string) => file === zoom.in : (file: string) => packageOf(file) === zoom.package;
    const chosen = through(inside);
    for (const line of lines) {
      if (!chosen(line)) continue;
      const files = 'loaded' in line.stop! ? line.stop.loaded : [line.stop!.place.file];
      for (const file of files) {
        const home = packageOf(file);
        if (home !== undefined && inside(file)) open.add(home);
      }
    }
    const asked = 'in' in zoom ? `the file \`${zoom.in}\`` : `the package \`${zoom.package}\``;
    return { lines: window(lines, chosen, 1), open, asked, kept: `the steps through ${asked}, and the step either side of each run of them` };
  }
  const steps = lines.filter((line) => line.step !== undefined).length;
  if (zoom.around > steps) throw new OperatorError(`--around ${zoom.around} is past the end: this route has ${steps} steps`);
  return { lines: window(lines, (line) => line.step === zoom.around, AROUND), open, kept: `the ${AROUND} steps either side of step ${zoom.around}, and the loops they sit in` };
}

/** Steps shown either side of the one `--around` names. */
const AROUND = 3;

export function formatStory(answer: StoryAnswer, format: 'text' | 'json'): string {
  if ('comparison' in answer) return formatComparison(answer.comparison, format, answer.cases);
  if ('run' in answer) return formatRun(answer.run, format);
  if ('outcomes' in answer) return formatOutcomes(answer.outcomes, format);
  if ('explained' in answer) return formatExplained(answer.explained, format);
  if ('growth' in answer) return format === 'json' ? `${JSON.stringify({ growth: growthJson(answer.growth) }, null, 2)}\n` : `${growthText(answer.growth).join('\n')}\n`;
  if ('amplifiers' in answer) return format === 'json' ? `${JSON.stringify({ amplifiers: amplifiersJson(answer.amplifiers) }, null, 2)}\n` : `${amplifiersText(answer.amplifiers).join('\n')}\n`;
  if ('stories' in answer) return storiesText(answer.stories, format);
  const { route } = answer;
  const packages = answer.packages ?? {};
  const packageOf = (file: string): string | undefined => packages[file];
  const own = packageOf(route.file);
  const lines = numbered(route);
  const steps = lines.filter((line) => line.step !== undefined).length;
  // What every json answer opens with: the route but its steps, its package, and which readings it was read from.
  const headJson = () => {
    const { before: _before, route: _route, untaken: _untaken, ...head } = route;
    const { reading } = answer;
    return {
      ...head, ...(own === undefined ? {} : { package: own }),
      ...(reading === undefined ? {} : { readings: reading.of, label: reading.label, written: reading.written, unmatched: reading.unmatched }),
    };
  };
  if (answer.zoom !== undefined && 'page' in answer.zoom) {
    const pattern = answer.zoom.page;
    if (format === 'json') return `${JSON.stringify({ ...headJson(), steps, page: pageJson(route, pattern) }, null, 2)}\n`;
    return `${[...header(route, steps, answer.reading), ...pageText(route, pattern)].join('\n')}\n`;
  }
  const { repeats } = answer;
  if (repeats !== undefined) {
    if (format === 'json') return `${JSON.stringify({ ...headJson(), steps, repeats: repeatsJson(repeats) }, null, 2)}\n`;
    return `${[...header(route, steps, answer.reading), ...repeatsText(route, repeats)].join('\n')}\n`;
  }
  const part = partOf(lines, answer.zoom, packageOf, own);
  const drawn = drawings(part.lines, packageOf, part.open);
  const width = String(steps).length;
  const starts = armStarts(lines, route.untaken);
  const draw = (drawing: Drawing) => drawingText(drawing, route.before.length > 0, width, route.untaken, starts);
  const whole = answer.zoom !== undefined && 'whole' in answer.zoom;
  // The header, with the most lines said before the first step first: they give way before the route does.
  const heads = Array.from({ length: SAID + 1 }, (_, fewer) => `${header(route, steps, answer.reading, SAID - fewer).join('\n')}\n`);
  const least = heads.reduce((a, b) => (b.length < a.length ? b : a));
  const sizes: number[] = [];
  /** What follows the header when the part is drawn at one level. */
  const told = (at: number, body: readonly string[]): string => {
    const text: string[] = [];
    const reading = drawn[at]!;
    if (steps === 0) text.push('', '  the test ran no instrumented code');
    else if (part.lines.length === 0) text.push('', `  the test does not go through ${part.asked ?? 'such a step'}`);
    else {
      if (at + 1 < drawn.length) {
        text.push(
          `  drawn by ${reading.level}: by ${drawn[at + 1]!.level} it would be ${sizes[at + 1]} characters, and a story is kept under ${BUDGET};`,
          '  narrow it with --in <file>, --package <name> or --around <step>, or read every step with --whole',
        );
      }
      if (part.kept !== undefined) text.push(`  ${part.kept}`);
      text.push(...keyOf(reading), ...body);
    }
    return `${text.join('\n')}\n`;
  };
  // Finest first: a level says how long the whole answer would be one level down.
  const texts: string[] = [];
  for (let at = drawn.length - 1; at >= 0; at -= 1) {
    texts[at] = told(at, draw(drawn[at]!));
    sizes[at] = heads[0]!.length + texts[at]!.length;
  }
  const chosen = pick(texts.map((text) => least.length + text.length), whole);
  const reading = drawn[chosen]!;
  if (format === 'json') {
    const finer = chosen + 1 < drawn.length ? { level: drawn[chosen + 1]!.level, characters: sizes[chosen + 1] } : undefined;
    const shown = 'lines' in reading ? { ...reading, lines: reading.lines.map(lineJson) } : reading;
    const never = 'lines' in reading ? drawnUntaken(reading.lines, route.untaken) : [];
    return `${JSON.stringify({
      ...headJson(), steps, reading: shown, ...(never.length === 0 ? {} : { untaken: never }),
      ...(finer === undefined ? {} : { finer }),
    }, null, 2)}\n`;
  }
  const text = texts[chosen]!;
  const head = whole ? heads[0] : heads.find((each) => each.length + text.length < BUDGET);
  if (head !== undefined) return `${head}${text}`;
  return `${least}${fitted(reading as Coarsest, BUDGET - least.length, (drawing, left) => told(chosen, [...draw(drawing), ...left]))}`;
}

/** What `drawings` puts first. */
type Coarsest = Extract<Drawing, { readonly level: 'packages' | 'files' }>;

/** The most packages or files told under `room` characters, at least one, with how many are left out. */
function fitted(reading: Coarsest, room: number, told: (drawing: Drawing, left: readonly string[]) => string): string {
  const rows = reading.level === 'packages' ? reading.packages.length : reading.files.length;
  if (rows < 2) return told(reading, []);
  const cut = (shown: number): string => {
    const fewer: Coarsest = reading.level === 'packages'
      ? { ...reading, packages: reading.packages.slice(0, shown) }
      : { ...reading, files: reading.files.slice(0, shown) };
    const left = rows - shown;
    return told(fewer, [`  … and ${left} more ${left === 1 ? reading.level.slice(0, -1) : reading.level}`]);
  };
  let fits = 1;
  let over = rows;
  while (over - fits > 1) {
    const middle = (fits + over) >> 1;
    if (cut(middle).length < room) fits = middle;
    else over = middle;
  }
  return cut(fits);
}

/** What a drawing's marks mean, said above it. */
function keyOf(reading: Drawing): string[] {
  const text: string[] = [];
  if (reading.level === 'steps') {
    text.push(`  passed through ${listed(reading.passed)}, one line for each series of steps in a row there; open one with --package <name>`);
  }
  if (reading.level === 'declarations') {
    text.push('  key  step   the test going into a function or coming back to it; 39×6 is step 39, repeated 6 times');
  }
  if ('lines' in reading) {
    text.push(
      '  key  step   one function, method or callback, from the test going in or coming back until it goes to another',
      '       ×N     beside a function, how many times the test called it at this step; beside a branch or a loop, how',
      '              many times it ran there; under `steps a-b ran N times`, every pass of them is added',
      '       ✗      a branch the test never took, or a loop whose body never ran',
      '       ↑      a branch or a loop body the test went into at an earlier step; this step runs inside it',
      '       in 255 then:  inside the `then` branch of the `if` on line 255',
    );
  }
  return text;
}

/** What is said above a drawing, with up to `opening` lines of each kind said before the first step. */
function header(route: Route, steps: number, reading: Extract<StoryAnswer, { route: Route }>['reading'], opening = SAID): string[] {
  const files = route.files.length;
  const lines = [
    `story  ${route.file} > ${route.name}`,
    ...(route.project === undefined ? [] : [`  under the project ${route.project}`]),
    `  goes through ${files} ${files === 1 ? 'file' : 'files'} in ${steps} ${steps === 1 ? 'step' : 'steps'}`,
  ];
  if (reading !== undefined && reading.of > 1) {
    const label = reading.label === undefined ? '' : `, labelled ${reading.label}`;
    const written = reading.written === undefined ? '' : `, written ${new Date(reading.written).toISOString()}`;
    lines.push(`  the newest of ${reading.of} readings${label}${written}${reading.unmatched === undefined ? '; set them against each other with --compare' : ''}`);
  }
  if (reading?.unmatched !== undefined) lines.push(`  ${reading.unmatched}`);
  if (route.stopped === true) lines.push('  the test threw or rejected, so the route ends where it stopped');
  if (route.lost === true) lines.push('  a page the test ran in was gone before what it ran there was read, so the route is missing that');
  lines.push(...untapedText(route).map((line) => `  ${line}`));
  if (route.interleaved > 0) {
    lines.push(`  another test's work ran in the middle of this one ${times(route.interleaved)}, and is left out`);
  }
  if (route.documents !== undefined) {
    lines.push(
      `  ran in ${route.documents} page documents, each said where the route moves into it; a ref is its own document's,`
        + ' and what two of them did within one test line is in the order it reached the runner, not the order it ran',
    );
  }
  lines.push(...unnotedText(route).map((line) => `  ${line}`));
  for (const [part, said] of [['before the test', route.opening?.before], ['the test', route.opening?.route]] as const) {
    if (said === undefined) continue;
    lines.push(`  said as ${part} began, before its first step:`, ...saidText(said, '    ', opening));
  }
  lines.push(...unresolvedText(route).map((line) => `  ${line}`));
  return lines;
}

function lineJson(line: Line | Gap | Through): unknown {
  if ('gap' in line || 'through' in line) return line;
  const { step, depth, before, stop, times, span } = line;
  return stop === undefined ? { repeats: times, steps: span, depth, before } : { step, depth, before, ...stop };
}

/** What the declarations a drawing draws never went into: the route carries it once, and so does the reading. */
function drawnUntaken(lines: readonly (Line | Gap | Through)[], untaken: readonly Untaken[]): Untaken[] {
  const drawn = new Set(lines.flatMap((line) =>
    'gap' in line || 'through' in line || line.stop === undefined || 'loaded' in line.stop ? [] : [line.stop.place.at]));
  return untaken.filter(({ place: at }) => drawn.has(at.at));
}

function times(count: number): string {
  return count === 1 ? 'once' : count === 2 ? 'twice' : `${count} times`;
}
