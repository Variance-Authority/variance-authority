// compass: variance-authority.acquisition

import type { Viewport } from '@variance-authority/core/format';
import type { BaselineKey } from '@variance-authority/raster';
import { originOf, type SubjectOrigin } from '@variance-authority/report';
import { storySubjectId, toSubjects } from '@variance-authority/storybook';
import { readStoryIndex } from '@variance-authority/storybook/read';
import type { Config } from '../config.js';
import { messageOf } from '../config-values.js';
import { OperatorError } from '../exit.js';
import type { Plan, PlannedSubject } from './collector.js';

/**
 * Plan a run from a built Storybook's index.
 *
 * The generic half. Reading a declared index and applying exclusion policy needs
 * no browser, so it happens here where it can be tested — and every story the
 * index declared that this run will not observe becomes a `notObserved` entry
 * with the adapter's own reason attached.
 */
export async function planStorybook(
  indexPath: string,
  viewport: Viewport,
  excludeTags?: readonly string[],
): Promise<Plan> {
  // An index that is missing or malformed is a fact about the project's Storybook.
  const index = await readStoryIndex(indexPath).catch((error: unknown) => {
    throw new OperatorError(messageOf(error), { cause: error });
  });
  const plan = toSubjects(index, {
    viewport,
    ...(excludeTags !== undefined ? { excludeTags } : {}),
  });

  return {
    subjects: plan.subjects.map((story) => ({
      subject: story.subject,
      ...(story.viewport !== undefined ? { viewport: story.viewport } : {}),
      ...(story.story.tags.length > 0 ? { tags: story.story.tags } : {}),
      title: story.story.title,
      name: story.story.name,
      declaredIn: story.story.importPath.replace(/^\.\//, ''),
    })),
    notObserved: plan.excluded.map((entry) => ({
      subject: storySubjectId(entry.id),
      kind: 'excluded' as const,
      because: entry.reason,
    })),
    warnings: plan.warnings,
  };
}

/**
 * The store key a planned subject is looked up under and written to.
 *
 * One function because three callers build it — the run's working-set
 * declaration, selection's sidecar read, and the observation itself — and a key
 * carrying the file or the title at two of them would look a baseline up at a
 * path the third never wrote it to. That failure reads as `new`, and `new` records
 * whatever is on screen.
 */
export function keyFor(planned: PlannedSubject): BaselineKey {
  return {
    subject: planned.subject.id,
    ...(planned.declaredIn !== undefined ? { file: planned.declaredIn } : {}),
    ...(planned.title !== undefined ? { title: planned.title } : {}),
    ...(planned.name !== undefined ? { name: planned.name } : {}),
  };
}

/** Where the subject comes from, read off the same fields as its key. */
export function originFor(planned: PlannedSubject): SubjectOrigin | undefined {
  const { subject, address } = planned;
  return originOf({ ...keyFor(planned), kind: subject.kind, ...(address === undefined ? {} : { address }) });
}

/** Plan a run from an explicit list. Nothing is excluded; the operator wrote it. */
export function planList(ids: readonly string[]): Plan {
  return {
    subjects: ids.map((id) => ({ subject: { id, kind: 'fixture' as const } })),
    notObserved: [],
    warnings: [],
  };
}

/** The generic half of planning, when the config named a source that has one. */
export async function planFor(config: Config): Promise<Plan | undefined> {
  if (config.subjects.kind === 'storybook') {
    return planStorybook(config.subjects.index, config.viewport, config.subjects.excludeTags);
  }

  // `collector` returns nothing on purpose: the collector's own `plan()` is the
  // answer, and handing it an empty one to return would make an *absent* plan
  // and a *discovered empty* plan indistinguishable — the second is a suite that
  // watches nothing and has to be able to say so.
  if (config.subjects.kind === 'collector') return undefined;

  return planList(config.subjects.ids);
}
