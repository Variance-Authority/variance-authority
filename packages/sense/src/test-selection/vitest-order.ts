/**
 * The order Vitest starts its files in, by the rule every runner shares
 * (`run-order.ts`), inside the order Vitest gives the run itself.
 *
 * Vitest's sequencer sorts by `sequence.groupOrder`, then by project, then
 * isolated files first, and only then by what its own cache holds of the last
 * run. The first three decide which files may share a worker and what runs
 * after what, so they stand: each stretch of one project's files is ordered by
 * itself, and no file leaves its stretch.
 */

// compass: variance-authority.reach

import { availableParallelism } from 'node:os';
import { relative } from 'node:path';
import { lineOf, runOrder, type OrderAsked, type RunOrder } from './run-order.js';

/** The part of a Vitest project that places its files among the others'. */
interface Project {
  readonly name?: string;
  readonly config?: { readonly maxWorkers?: number };
}

export interface OrderedSpec {
  readonly moduleId?: string;
  readonly project?: Project;
}

interface Result {
  readonly failed?: boolean;
}

/** What Vitest remembers of each file's last run: by spec from Vitest 5, which deprecates asking by name, and by name in Vitest 4. */
export interface ResultCache {
  getTestSpecificationResult?(spec: OrderedSpec): Result | undefined;
  getFileTestResults?(key: string): Result | undefined;
}

export interface OrderContext {
  readonly config: { readonly root?: string; readonly maxWorkers?: number };
  readonly cache?: ResultCache;
}

/**
 * `files`, as Vitest sorted them, with each project's own in the order
 * {@link runOrder} starts them, and the line of the first project it ordered.
 */
export function projectsOrdered<T extends OrderedSpec>(
  files: readonly T[],
  name: (file: T) => string,
  ctx: OrderContext,
  asked: Pick<OrderAsked, 'times' | 'hops'>,
): { readonly files: T[]; readonly line?: string } {
  const ordered: T[] = [];
  const said: RunOrder[] = [];
  for (let from = 0; from < files.length;) {
    const { project } = files[from]!;
    let to = from + 1;
    while (to < files.length && files[to]!.project === project) to++;
    const stretch = files.slice(from, to);
    const given = runOrder(stretch.map(name), {
      ...asked,
      workers: project?.config?.maxWorkers ?? ctx.config.maxWorkers ?? availableParallelism(),
      failed: (at) => failedLast(stretch[at]!, ctx),
    });
    said.push(given);
    ordered.push(...(given.order?.map((at) => stretch[at]!) ?? stretch));
    from = to;
  }
  return { files: ordered, ...lineOf(said) };
}

function failedLast(file: OrderedSpec, { cache, config }: OrderContext): boolean {
  if (cache?.getTestSpecificationResult !== undefined) return cache.getTestSpecificationResult(file)?.failed === true;
  const key = `${file.project?.name ?? ''}:${relative(config.root ?? '', file.moduleId ?? '')}`;
  return cache?.getFileTestResults?.(key)?.failed === true;
}
