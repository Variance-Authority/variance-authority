// Today's comparison of one case, as it is and with every object's number taken off (issue 2304's correction).
import { readFileSync } from 'node:fs';
import { compareLoaded, compareReadings } from '../../packages/sense/dist/story/compare.js';
import { regionsOfStory } from '../../packages/sense/dist/story/read.js';
import * as stories from '../../packages/sense/dist/story/decode.js';

const HARNESS = /story-plant|story-compare\/harness/;
const bare = (notes) => notes.map(([at, text]) => [at, /^(?:handed|holds|returned) /.test(text) ? text.replace(/=ref\d+(?!\d)/g, '=ref') : text]);

function load(entry) {
  const story = stories.decodeStory(readFileSync(entry.path));
  const read = regionsOfStory(entry.path, story);
  // A harness recorded as source reports the plant itself, which spoiled the second scoring.
  const own = read.files.find((file) => HARNESS.test(file));
  if (own) throw new Error(`the harness was recorded as source: ${own}`);
  return { ...read, story: { ...story, notes: bare(story.notes), beforeNotes: bare(story.beforeNotes) } };
}

const short = (told) => ({ parted: told.only.length + told.orders.length > 0, leftOut: told.leftOut, places: told.only.flatMap((o) => o.places.map((p) => p.at ?? p.path)).slice(0, 5), said: told.only.flatMap((o) => o.said).slice(0, 5), orders: told.orders.length });

export function todayAnswer(root, head, other, label) {
  const corrected = compareLoaded(root, [{ name: 'head', readings: head.map(load) }, { name: label, readings: other.map(load) }]);
  return { ...short(compareReadings(root, [{ name: 'head', readings: head }, { name: label, readings: other }])), readings: [head.length, other.length], corrected: short(corrected) };
}
