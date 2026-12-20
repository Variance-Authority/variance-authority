// compass: variance-authority.reach.story
/**
 * The stories a checkout holds, listed from their headers alone: a listing never reads a route, so it costs a file
 * open a reading, whatever the case went through. The route itself is read and told by the addon (`answer.ts`).
 */

import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { codeUnitOrder } from '@variance-authority/core/segment';
import type { BlockKind } from '../instrument/index.js';
import { storyDirectories } from './directory.js';
import stories from './format.cjs';
import { storyHeader } from './decode.js';
import { inCheckout } from './story-regions.js';

/** A declaration a route goes through. */
export interface Place {
  readonly file: string;
  /** The declaration's name path, `Cart/removeItem`; empty for the module's top level. */
  readonly name: string;
  readonly kind: BlockKind;
  /** The coordinate of the region the place is drawn by, `src/cart.ts#Cart/removeItem/entry` — its first region where it has no `entry`; the file alone where the record does not hold its regions. */
  readonly at: string;
  readonly startLine?: number;
  readonly endLine?: number;
}

/** One reading on disk, as a listing names it. */
export interface StoryEntry {
  readonly path: string;
  readonly file: string;
  readonly name: string;
  /** The project the case ran under, where its runner names one. */
  readonly project?: string;
  readonly visits: number;
  /** When the reading was written, in milliseconds since the epoch. */
  readonly written?: number;
  /** The recorded cycle that wrote this reading, where the writer named it. */
  readonly storyRun?: string;
  /** The process that wrote this reading, and how many readings it wrote before: the first of a family's ran its code cold. */
  readonly process?: string;
  readonly place?: number;
  /** The writer may have discarded earlier readings of this case. */
  readonly retentionReached?: true;
  /** What the run called it: the value of `VARIANCE_AUTHORITY_STORY` when it was not `1`. */
  readonly label?: string;
  readonly stopped?: boolean;
  readonly lost?: boolean;
}
/** Every reading in this checkout, by test file, then case name, then project, then newest first. */
export function listStories(root: string): StoryEntry[] {
  const entries: StoryEntry[] = [];
  for (const directory of storyDirectories(root)) {
    if (!existsSync(directory)) continue;
    for (const readings of stories.readingGroups(readdirSync(directory)).values()) {
      const retentionReached = readings.length >= stories.READINGS;
      for (const { name, reading } of readings) {
        const path = join(directory, name);
        const story = storyHeader(path);
        entries.push({
          path,
          file: inCheckout(root, story.file),
          name: story.name,
          ...(story.project === undefined ? {} : { project: story.project }),
          visits: story.visits,
          ...(reading.written === undefined ? {} : { written: reading.written }),
          ...(reading.storyRun === undefined ? {} : { storyRun: reading.storyRun }),
          ...(reading.process === undefined ? {} : { process: reading.process, place: reading.place! }),
          ...(retentionReached ? { retentionReached: true } : {}),
          ...(reading.label === undefined ? {} : { label: reading.label }),
          ...(story.stopped === undefined ? {} : { stopped: story.stopped }),
          ...(story.lost === undefined ? {} : { lost: story.lost }),
        });
      }
    }
  }
  return entries.sort((left, right) =>
    codeUnitOrder(left.file, right.file)
    || codeUnitOrder(left.name, right.name)
    || codeUnitOrder(left.project ?? '', right.project ?? '')
    || (right.written ?? 0) - (left.written ?? 0)
    || codeUnitOrder(left.path, right.path));
}
