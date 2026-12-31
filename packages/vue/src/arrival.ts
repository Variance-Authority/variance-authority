// compass: variance-authority.stability.arrival
import { suspenseReason } from '@variance-authority/core/format';
import { applicationChain, authorName, nameOf } from './component.js';
import { isHeldBy, reaches, readVue } from './vnode.js';

/** Look once for a `<Suspense>` the subject holds that is still waiting. ADR-0037. */
export function lookForSuspense(root: Element, subjectId: string) {
  const page = readVue(root.ownerDocument);
  const present = reaches(page, root);
  const held = page.boundaries.filter((boundary) => isHeldBy(root, boundary));
  const waiting = held.filter((boundary) => boundary.pending);
  return {
    present,
    pending: waiting.length > 0,
    final: held.length === 0,
    refusal: (waitedMs: number) =>
      suspenseReason({
        subjectId,
        waitedMs,
        waiting: waiting.map(({ instance, author }) => {
          const createdBy = authorName(author);
          return {
            owners: Array.from(applicationChain(instance), nameOf),
            ...(createdBy === undefined ? {} : { createdBy }),
          };
        }),
        held: present ? held.length : null,
        tree: 'Vue application',
      }),
  };
}
