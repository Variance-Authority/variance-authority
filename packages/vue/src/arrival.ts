// compass: variance-authority.stability.arrival
import { arrivalReason, awaitArrival } from '@variance-authority/core/format';
import { applicationChain, authorName, nameOf } from './component.js';
import { isHeldBy, reaches, readVue, type Boundary } from './vnode.js';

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
  const refusal = arrivalReason({
    subjectId,
    kind: 'Suspense boundary',
    waitedMs,
    loading: waiting.map(describeBoundary),
    finished: !present
      ? 'no Vue application was found under its root at all'
      : held === 0
        ? 'it holds no Suspense boundary at all'
        : `all ${held} of its Suspense boundaries had resolved after ${Math.round(waitedMs)}ms`,
  });
  return { present, pending, refusal };
}

function describeBoundary({ instance, author }: Boundary): string {
  const owners = Array.from(applicationChain(instance), nameOf);
  const writer = authorName(author);
  return (
    (owners.length > 0 ? `<Suspense> inside ${owners.join(' ← ')}` : '<Suspense> at the root of the subject') +
    (writer === undefined ? '' : `, written by ${writer}`)
  );
}
