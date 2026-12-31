import { arrivalReason, awaitArrival, type Diagnostic } from '@variance-authority/core/format';
import { deferredIn, describeDeferred, isLoading } from './deferred.js';
import { overlaysIn, overlaysOf } from './overlay.js';
import { provenanceReader } from './provenance.js';
import { angularDebug, isRendered } from './runtime.js';
import { treeOf } from './tree.js';

/**
 * Angular as the `FrameworkAdapter` a page agent takes from `@variance-authority/dom`.
 *
 * Its types are inferred rather than imported, so that reading Angular does not
 * pull extraction in. The agent that joins the two is where they are checked
 * against each other.
 */
export function angularAdapter() {
  return {
    mounted: async (
      root: Element,
      request: {
        readonly subjectId: string;
        readonly outstanding?: (of: 'any' | 'script') => Promise<boolean>;
      },
    ) => {
      // A route is a script Angular loads after it has started, so a page that
      // has rendered is still waited for while one is arriving.
      while (await request.outstanding?.(isStarting(root) ? 'any' : 'script')) continue;
      return { present: isAngular(root), diagnostics: notes(root, request.subjectId) };
    },

    settled: async (
      root: Element,
      request: { readonly subjectId: string; readonly timeoutMs?: number },
    ) => {
      const { blocks, waitedMs } = await awaitArrival(
        () => {
          const blocks = deferredIn(root);
          return { blocks, pending: blocks.some(isLoading), final: blocks.length === 0 };
        },
        {
          ...(request.timeoutMs === undefined ? {} : { timeoutMs: request.timeoutMs }),
          now: () => performance.now(),
          sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
        },
      );
      const loading = blocks.filter(isLoading);
      return {
        present: isAngular(root),
        pending: loading.length > 0,
        refusal: arrivalReason({
          subjectId: request.subjectId,
          kind: '@defer block',
          waitedMs,
          loading: loading.map(describeDeferred),
          finished:
            blocks.length === 0
              ? 'it holds no @defer block that can be read'
              : `none of its ${blocks.length} @defer block(s) was loading after ${Math.round(waitedMs)}ms`,
        }),
      };
    },

    readers: () => {
      const ng = angularDebug();
      if (ng === undefined) return { portalsOf: overlaysOf };
      // One tree for one collection: every node climbs through the same ancestors.
      const tree = treeOf(ng);
      return {
        portalsOf: (root: Element) => overlaysIn(tree, root),
        provenanceOf: provenanceReader(ng, tree),
      };
    },
  };
}

/** Whether Angular renders the subject, something inside it or something around it. */
function isAngular(root: Element): boolean {
  return isMarked(root) || hasRendered(root);
}

/** Whether the markup says Angular wrote it, which a server's does before Angular starts. */
function isMarked(root: Element): boolean {
  return root.closest('[ng-version]') !== null || root.querySelector('[ng-version]') !== null;
}

function hasRendered(root: Element): boolean {
  const around = root.closest('[ng-version]');
  return [root, ...(around === null ? [] : [around]), ...root.querySelectorAll('*')].some(isRendered);
}

/** Angular is on the page and has not rendered the subject yet. */
function isStarting(root: Element): boolean {
  return (angularDebug() !== undefined || isMarked(root)) && !hasRendered(root);
}

/** Why a page Angular rendered names no component. Said once, so the absence does not read as a page nobody wrote. */
function notes(root: Element, subjectId: string): Diagnostic[] {
  if (!isAngular(root)) return [];
  if (!hasRendered(root)) {
    return [
      {
        severity: 'warn',
        code: 'angular-not-started',
        message:
          `${subjectId} is markup Angular rendered on a server, and Angular had not started in the page once nothing ` +
          'it requested was still arriving, so its components were not read.',
      },
    ];
  }
  if (angularDebug() !== undefined) return [];
  return [
    {
      severity: 'warn',
      code: 'angular-names-absent',
      message:
        `Angular renders ${subjectId}, but this build names no component, so a difference cannot say which one ` +
        'caused it. An overlay outside the subject cannot be placed, and a `@defer` block that is still loading ' +
        'cannot be told from a finished one. Capture a development build, or set `optimization.scripts` to `false` ' +
        'in the build configuration this page is served from.',
    },
  ];
}
