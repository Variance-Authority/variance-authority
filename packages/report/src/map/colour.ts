// compass: variance-authority.report
/** Where each box of a picture is placed, and what each colouring says of it. */

import { changeAbsent, changedIn, type ViewChange } from './change.js';
import { concurrentAbsent, concurrentCounts, type ViewConcurrent } from './concurrent.js';
import { landedAbsent, runsOf, type ViewLanded } from './landed.js';
import type { Gap, ViewOwn } from './own.js';
import { codeUnitOrder } from '@variance-authority/core/segment';
import { gathered } from './rows.js';
import type { Box, DrawnMap, Picture } from './code-map.js';

const GAP = 10;
const GUTTER = 90;
const BETWEEN = 34;
const WIDTH = 1498;
/** Areas are few and their names long: four to a row, each row half a box aside so a line passes between the boxes of the next. */
const SHAPES = {
  areas: { columns: 4, box: 250, pitch: 312, between: 56 },
  packages: { columns: 8, box: 166, pitch: 176, between: BETWEEN },
  folders: { columns: 8, box: 166, pitch: 176, between: BETWEEN },
} as const;

export interface Placed {
  readonly width: number;
  readonly height: number;
  /** How wide every box is. */
  readonly wide: number;
  /** How tall every box is: taller where boxes carry a note. */
  readonly tall: number;
  readonly rows: readonly { readonly label: string; readonly top: number; readonly height: number }[];
  readonly at: ReadonlyMap<string, { readonly x: number; readonly y: number }>;
}

const areaOrder = (a: string | undefined, b: string | undefined): number => {
  const [left, right] = [a, b].map((id) => (id === undefined ? [Infinity] : id.split('.').map(Number)));
  for (let at = 0; at < Math.max(left!.length, right!.length); at += 1) {
    const [x, y] = [left![at] ?? 0, right![at] ?? 0];
    if (x !== y) return x < y ? -1 : 1;
  }
  return 0;
};

/** Every box's place: the highest row first, wrapped into as many lines as it needs, its areas side by side. */
export function placed({ boxes, kind }: Picture): Placed {
  const { columns, box: wide, pitch, between } = SHAPES[kind];
  const tall = boxes.some(({ note }) => note !== undefined) ? 44 : 32;
  const at = new Map<string, { x: number; y: number }>();
  const rows: { label: string; top: number; height: number }[] = [];
  let top = 0;
  for (const row of kind === 'areas' ? chunked(boxes, columns) : layered(boxes)) {
    const aside = kind === 'areas' && rows.length % 2 === 1 ? pitch / 2 : 0;
    row.forEach((held, index) => at.set(held.key, { x: GUTTER + aside + (index % columns) * pitch, y: top + Math.floor(index / columns) * (tall + GAP) }));
    const height = Math.ceil(row.length / columns) * (tall + GAP) - GAP;
    const layers = row.map(({ layer }) => layer);
    rows.push({ label: `${kind === 'areas' ? 'around ' : 'layer '}${spanned(Math.min(...layers), Math.max(...layers))}`, top, height });
    top += height + between;
  }
  return { width: WIDTH, height: Math.max(top - between, 0), wide, tall, rows, at };
}

/** The boxes of each layer, the highest first; a layer with no box has no row. */
function layered(boxes: readonly Box[]): Box[][] {
  const byLayer = gathered(boxes.length, (row) => String(boxes[row]!.layer));
  return [...byLayer.keys()].sort((a, b) => Number(b) - Number(a)).map((layer) => byLayer.get(layer)!.map((held) => boxes[held]!).sort((a, b) => areaOrder(a.area, b.area) || codeUnitOrder(a.key, b.key)));
}

/** The boxes by layer, the highest first, `size` to a row: areas rarely share a middle layer. */
function chunked(boxes: readonly Box[], size: number): Box[][] {
  const sorted = [...boxes].sort((a, b) => b.layer - a.layer || areaOrder(a.area, b.area) || codeUnitOrder(a.key, b.key));
  return Array.from({ length: Math.ceil(sorted.length / size) }, (_, at) => sorted.slice(at * size, (at + 1) * size));
}

const spanned = (low: number, high: number): string => (low === high ? `${low}` : `${low}–${high}`);

/** A bucket of a colouring; one without a colour is drawn hollow. */
export interface Bucket {
  readonly name: string;
  readonly colour?: string;
}

/** One way to colour the boxes. */
export interface Colouring {
  readonly id: string;
  /** What the control calls it. */
  readonly label: string;
  readonly hint: string;
  /** Why it cannot be chosen. */
  readonly absent?: string;
  readonly buckets: readonly Bucket[];
  /** The lines it marks, where it marks any. */
  readonly marks?: { readonly name: string; /** How strong the line is drawn, above 0 and up to 1; nothing for one not marked. */ strength(from: string, taken: string): number | undefined };
  /** The buckets a box is in, by position, with the share of it each holds. */
  of(held: Box): readonly { readonly bucket: number; readonly share: number }[];
}

/** What is in no category of its own. */
export const REST = '#8f8580';
/** Told apart in this order under the common colour deficiencies; orange is left for what is selected. */
export const CATEGORIES = ['#338ced', '#00a888', '#d28e05', '#e24d8b', '#9887ef'] as const;
const LAYERS = ['#7a5f24', '#9a7830', '#b7923a', '#d3b160', '#ecd08c'] as const;
const ENTERED = ['#3f5f48', '#5f8a6d', '#8db59b', '#c4dfcd'] as const;
const COUNTED = ['#2c5688', '#3a76b8', '#4f97e0', '#86bbf1', '#c0dcfa'] as const;
const ROLES: Readonly<Record<string, string>> = { production: '#338ced', test: '#d28e05', support: REST, 'loose end': '#e24d8b' };
/** By rank from `F`: what no test entered, then each share entered a shade lighter. Reading what tests check grades higher, in a colour apart. */
const GRADED = ['#e24d8b', ENTERED[0], ENTERED[1], ENTERED[3]] as const;
/** The colour of step `at` of `steps`, spread over the whole of `ramp`. */
const shade = (ramp: readonly string[], at: number, steps: number): string => ramp[steps === 1 ? 2 : Math.round((at * (ramp.length - 1)) / (steps - 1))]!;
const whole = (bucket: number) => [{ bucket, share: 1 }] as const;
/** The share of each bucket `counts` has something in; undefined where it has nothing in any. */
const split = (counts: readonly number[]): ReturnType<Colouring['of']> | undefined => {
  const all = counts.reduce((sum, held) => sum + held, 0);
  return all === 0 ? undefined : counts.flatMap((held, bucket) => (held === 0 ? [] : [{ bucket, share: held / all }]));
};

function byArea({ areas, kind }: Picture): Colouring {
  const named = areas.slice(0, CATEGORIES.length);
  const smaller = areas.length > named.length;
  const buckets: Bucket[] = [...named.map(({ id, name }, at) => ({ name: `${id} ${name}`, colour: CATEGORIES[at]! })), ...(smaller ? [{ name: 'a smaller area', colour: REST }] : []), { name: 'no area' }];
  return {
    id: 'area',
    label: 'area',
    hint: 'packages that import each other, gathered by the code map; the number on a package is its area',
    ...(areas.length > 0 ? {} : { absent: kind === 'folders' ? 'the folders of one package are in one area' : 'nothing here is gathered into areas' }),
    buckets,
    of: ({ area }) => {
      const at = areas.findIndex(({ id }) => area === id || area?.startsWith(`${id}.`));
      return whole(at === -1 ? buckets.length - 1 : Math.min(at, named.length));
    },
  };
}

function byLayer({ boxes, kind }: Picture): Colouring {
  const layers = boxes.map(({ layer }) => layer);
  const [lowest, highest] = [Math.min(...layers), Math.max(...layers)];
  const all = highest - lowest + 1;
  const steps = Math.min(all, LAYERS.length);
  const step = (layer: number) => Math.floor(((layer - lowest) * steps) / all);
  const range = (at: number): string => {
    const from = lowest + Math.ceil((at * all) / steps);
    const to = lowest + Math.ceil(((at + 1) * all) / steps) - 1;
    return `${from === to ? 'layer' : 'layers'} ${spanned(from, to)}`;
  };
  // The highest layer is drawn first, so the legend names it first.
  const buckets = Array.from({ length: steps }, (_, index) => steps - 1 - index).map((at) => ({ name: range(at), colour: shade(LAYERS, at, steps) }));
  const middle = kind === 'areas' ? '; an area stands at the middle layer of its packages' : '';
  const hint = kind === 'folders' ? 'a folder is one above the highest it takes; where folders import each other in a circle, the imports against its main direction are not counted' : `layer 1 takes no other package, and every other is one above the highest it takes; packages that import each other share a layer${middle}`;
  return { id: 'layer', label: 'layer', hint, buckets, of: ({ layer }) => whole(steps - 1 - step(layer)) };
}

function byRole({ boxes, kind }: Picture, { roles }: DrawnMap): Colouring {
  const kept = boxes.some(({ counts }) => counts !== undefined);
  return {
    id: 'role',
    label: 'role of files',
    hint: `what the files of each ${kind.slice(0, -1)} are for; one that holds several is counted in each`,
    ...(kept ? {} : { absent: 'the code map keeps no roles where git does not list the checkout' }),
    buckets: [...roles.map((name) => ({ name, colour: ROLES[name] ?? REST })), { name: 'no counted file' }],
    of: ({ counts = [] }) => split(counts) ?? whole(roles.length),
  };
}

/** The buckets of a share of regions entered, `none` naming the one of a box with nothing entered. */
const shares = (none: string): readonly Bucket[] => [
  { name: 'over 75%', colour: ENTERED[3] },
  { name: '51–75%', colour: ENTERED[2] },
  { name: '26–50%', colour: ENTERED[1] },
  { name: 'up to 25%', colour: ENTERED[0] },
  { name: none, colour: REST },
  { name: 'nothing recorded' },
];
/** The bucket of `entered` out of `regions`. */
const shareOf = (entered: number, regions: number) => whole(regions === 0 ? 5 : entered === 0 ? 4 : 4 - Math.ceil((entered / regions) * 4));

function byEntered({ kind }: Picture, missing: string | undefined): Colouring {
  return {
    id: 'entered',
    label: 'what tests entered',
    hint: `the share of the recorded functions, branches and module bodies of each ${kind.slice(0, -1)} that a test entered; entered is not checked`,
    ...(missing === undefined ? {} : { absent: missing }),
    buckets: shares('no test entered'),
    of: ({ recorded: { regions, entered } = { regions: 0, entered: 0 } }) => shareOf(entered, regions),
  };
}

function byOwn({ kind }: Picture, map: DrawnMap, missing: string | undefined, own: ViewOwn | undefined, gaps: readonly Gap[]): Colouring {
  const counts = own === undefined || 'unread' in own ? undefined : own;
  const directories = new Map(map.packages.map((held) => [held.package, held.directory]));
  const strengths = new Map(gaps.map(({ from, to, gap }) => [`${from.package}\0${to.package}`, gap / gaps[0]!.gap]));
  const absent = kind === 'folders' ? 'it is counted for a package, not for a folder' : own === undefined ? missing ?? 'nothing is recorded' : 'unread' in own ? own.unread : undefined;
  return {
    id: 'own',
    label: 'what own tests entered',
    hint: `the share of the functions, branches and module bodies of each ${kind.slice(0, -1)} that a test of the same package entered, in every recorded suite; entered is not checked`,
    ...(absent === undefined ? {} : { absent }),
    buckets: [...shares('none entered by its own tests'), { name: 'recorded, not counted' }],
    // A line between areas stands for many imports, some each way; the table below names every one.
    ...(kind === 'packages' ? { marks: { name: 'import of a less-tested package, stronger for a wider gap', strength: (from: string, taken: string) => strengths.get(`${from}\0${taken}`) } } : {}),
    of: ({ packages }) => {
      const held = packages.flatMap((name) => counts?.packages[directories.get(name)!] ?? []);
      if (held.length === 0 && packages.some((name) => counts?.uncounted[directories.get(name)!] !== undefined)) return whole(6);
      return shareOf(held.reduce((sum, one) => sum + one.own, 0), held.reduce((sum, one) => sum + one.regions, 0));
    },
  };
}

/** The functions at each grade under every directory a suite recorded, as `variance grow --file <directory>` counts them. */
export interface GradeCounts {
  /** The ladder, lowest first, in the order every count is in. */
  readonly grades: readonly string[];
  /** By directory, as {@link listedDirectories} spells it; a directory nothing is recorded under has none. */
  readonly counts: Readonly<Record<string, readonly number[]>>;
  /** Each suite the counts leave out, and why. */
  readonly left: readonly string[];
}

/** The counts a page carries, or why it carries none. */
export type ViewGrades = GradeCounts | { readonly unread: string };

function byGrade({ kind }: Picture, missing: string | undefined, read: ViewGrades | undefined): Colouring {
  const { grades, counts }: Pick<GradeCounts, 'grades' | 'counts'> = read === undefined || 'unread' in read ? { grades: [], counts: {} } : read;
  const held = grades.map((_, rank) => Object.values(counts).some((functions) => functions[rank]! > 0));
  // The highest first, as the shares are, and only those a function is at.
  const ranks = grades.flatMap((_, at) => (held[grades.length - 1 - at] ? [grades.length - 1 - at] : []));
  const absent = read === undefined ? missing ?? 'nothing is recorded' : 'unread' in read ? read.unread : undefined;
  return {
    id: 'grade',
    label: 'grade of functions',
    hint: `how the functions anywhere under each ${kind.slice(0, -1)}, nested ones included, split by the grade variance grow gives them, in every suite recorded on this machine, a file’s own top-level code counting as one: F no test entered, E a test entered under half of, D half or more, C all of. A grade from F to C is what tests entered, not what they check`,
    ...(absent === undefined ? {} : { absent }),
    buckets: [...ranks.map((rank) => ({ name: grades[rank]!, colour: GRADED[rank] ?? CATEGORIES[0] })), { name: 'recorded, no function graded', colour: REST }, { name: 'nothing recorded' }],
    of: ({ directories }) => {
      const known = directories.flatMap((directory) => (Object.hasOwn(counts, directory) ? [counts[directory]!] : []));
      if (known.length === 0) return whole(ranks.length + 1);
      const summed = ranks.map((rank) => known.reduce((sum, functions) => sum + functions[rank]!, 0));
      return split(summed) ?? whole(ranks.length);
    },
  };
}

function byChange({ kind }: Picture, map: DrawnMap, change: ViewChange): Colouring {
  const { edited, standing } = changedIn(map, change);
  const absent = kind === 'folders' ? 'it is drawn for a package, not for a folder' : changeAbsent(change);
  return {
    id: 'change',
    label: 'this change',
    hint: 'the packages this checkout edited since it left the mainline, committed or not, and those that import one of them, directly or through others; an import only a test makes is not followed, and it does not say whether the change is right',
    ...(absent === undefined ? {} : { absent }),
    buckets: [{ name: 'edited', colour: CATEGORIES[0] }, { name: 'stands on an edited package', colour: CATEGORIES[2] }, { name: 'neither', colour: REST }],
    of: ({ packages }) => {
      const [own, above] = [edited, standing].map((held) => packages.filter((name) => held.has(name)).length) as [number, number];
      return split([own, above, packages.length - own - above]) ?? whole(2);
    },
  };
}

/** What tells one colouring by a count from another. */
interface Counting extends Pick<Colouring, 'id' | 'label' | 'hint' | 'absent'> {
  /** By directory, as the map spells it; a package with none has none. */
  readonly counts: Readonly<Record<string, number>>;
  /** What is counted, one of them and several. */
  readonly one: string;
  readonly many: string;
}

/** Each package by the run its count falls in, an area split by its packages. */
function byCount(map: DrawnMap, { counts, one, many, ...named }: Counting): Colouring {
  const directories = new Map(map.packages.map((held) => [held.package, held.directory]));
  // Over the whole map, so a package keeps its colour from one picture to the next; the highest count first.
  const runs = [...runsOf(Object.values(counts), COUNTED.length)].reverse();
  return {
    ...named,
    buckets: [...runs.map(([low, high], at) => ({ name: `${spanned(low, high)} ${high === 1 ? one : many}`, colour: shade(COUNTED, runs.length - 1 - at, runs.length) })), { name: `no ${one}`, colour: REST }],
    of: ({ packages }) => {
      const held = Array<number>(runs.length + 1).fill(0);
      for (const name of packages) {
        const count = counts[directories.get(name)!];
        held[count === undefined ? runs.length : runs.findIndex(([low]) => count >= low)]! += 1;
      }
      return split(held) ?? whole(runs.length);
    },
  };
}

/** Why a count kept by package is not drawn, or `absent`. */
const unlessFolders = ({ kind }: Picture, absent: string | undefined): Pick<Colouring, 'absent'> => {
  const why = kind === 'folders' ? 'it is counted for a package, not for a folder' : absent;
  return why === undefined ? {} : { absent: why };
};

const byLanded = (picture: Picture, map: DrawnMap, landed: ViewLanded): Colouring =>
  byCount(map, {
    id: 'landed',
    label: 'how often it changes',
    hint: `the commits${'unread' in landed ? '' : ` on ${landed.mainline} since ${landed.after}`} that changed source of each package; a merge is one commit, a commit in several packages counts in each, and one by a bot, one with no source but tests and the repository’s first in none`,
    ...unlessFolders(picture, landedAbsent(landed)),
    counts: 'unread' in landed ? {} : landed.commits,
    one: 'commit',
    many: 'commits',
  });

const byConcurrent = (picture: Picture, map: DrawnMap, concurrent: ViewConcurrent): Colouring =>
  byCount(map, {
    id: 'concurrent',
    label: 'unmerged work',
    hint: 'how many unmerged changes edit each package, whatever files of it they edit: a worktree, with its uncommitted edits, and the branch it pushed are one change, each read when it moved in the last two hours. Two in one package are no conflict, and a package with none may still be one that a change not read here edits. A branch cut from another counts that branch’s files too, and a branch merged by squash or rebase counts while its worktree stands',
    ...unlessFolders(picture, concurrentAbsent(concurrent)),
    counts: concurrentCounts(concurrent),
    one: 'unmerged change',
    many: 'unmerged changes',
  });

/** What a page read beside its map, for the colourings that say something of it. */
export interface Read {
  /** Why nothing recorded is held. */
  readonly missing?: string | undefined;
  readonly own?: ViewOwn | undefined;
  /** The imports marked while it colours by own tests. */
  readonly gaps?: readonly Gap[];
  readonly grades?: ViewGrades | undefined;
  readonly change?: ViewChange | undefined;
  readonly landed?: ViewLanded | undefined;
  readonly concurrent?: ViewConcurrent | undefined;
}

/** Every colouring of `picture`, in the order the control lists them. */
export function colourings(picture: Picture, map: DrawnMap, { missing, own, gaps = [], grades, change, landed, concurrent }: Read): readonly Colouring[] {
  return [byArea(picture), byLayer(picture), byRole(picture, map), byEntered(picture, missing), byOwn(picture, map, missing, own, gaps), byGrade(picture, missing, grades), ...(change === undefined ? [] : [byChange(picture, map, change)]), ...(landed === undefined ? [] : [byLanded(picture, map, landed)]), ...(concurrent === undefined ? [] : [byConcurrent(picture, map, concurrent)])];
}
