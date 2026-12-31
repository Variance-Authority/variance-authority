// compass: variance-authority.stability.arrival
import { awaitArrival, suspenseReason } from '@variance-authority/core/format';
import { applicationChain, authorName, nameOf } from './component.js';
import { isHeldBy, reaches, readVue } from './vnode.js';

/** Wait until no `<Suspense>` the subject holds is waiting, and say what was found. ADR-0037. */
export async function settle(root: Element, subjectId: string, timeoutMs?: number) {
  const { present, held, waiting, pending, waitedMs } = await awaitArrival(
    () => {
      const page = readVue(root.ownerDocument);
      const present = reaches(page, root);
      const held = page.boundaries.filter((boundary) => isHeldBy(root, boundary));
      const waiting = held.filter((boundary) => boundary.pending);
      return { present, held: held.length, waiting, pending: waiting.length > 0, final: held.length === 0 };
    },
    {
      ...(timeoutMs === undefined ? {} : { timeoutMs }),
      now: () => performance.now(),
      // Vue announces a resolved boundary only to the component that wrote it, so the tree is read again.
      sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    },
  );
  const refusal = suspenseReason({
    subjectId,
    waitedMs,
    waiting: waiting.map(({ instance, author }) => {
      const createdBy = authorName(author);
      return {
        owners: Array.from(applicationChain(instance), nameOf),
        ...(createdBy === undefined ? {} : { createdBy }),
      };
    }),
    held: present ? held : null,
    tree: 'Vue application',
  });
  return { present, pending, refusal };
}
