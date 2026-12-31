// compass: variance-authority.normalization.provenance
import type { Diagnostic, OwnerFrame, Provenance } from '@variance-authority/core/format';
import { settle } from './arrival.js';
import { applicationChain, authorName, frameOf, vuePlace, type VuePlace } from './component.js';
import { isHeldBy, placeOf, reaches, readVue, type Instance, type VuePage } from './vnode.js';

/** What the page agent holds that Vue is read with. */
export interface VueAdapterOptions {
  /** Where the file of each component met while reading is put, once. Left out, no file is reported. */
  readonly places?: VuePlace[];
}

/**
 * Vue 3 as the `FrameworkAdapter` a page agent takes from `@variance-authority/dom`.
 *
 * Its types are inferred rather than imported, so that reading Vue does not
 * pull extraction in. The agent that joins the two is where they are checked
 * against each other.
 */
export function vueAdapter({ places = [] }: VueAdapterOptions = {}) {
  return {
    mounted: async (
      root: Element,
      request: {
        readonly subjectId: string;
        readonly outstanding?: (of: 'any' | 'script') => Promise<boolean>;
      },
    ) => {
      const isPresent = (): boolean => reaches(readVue(root.ownerDocument), root);
      let present = isPresent();
      while (!present && (await request.outstanding?.('script')) === true) present = isPresent();
      return { present, diagnostics: present ? [] : [absent(request.subjectId)] };
    },

    settled: (
      root: Element,
      { subjectId, timeoutMs }: { readonly subjectId: string; readonly timeoutMs?: number },
    ) => settle(root, subjectId, timeoutMs),

    readers: (_request: { readonly wiring?: boolean; readonly holdings?: boolean }) => {
      // One reading of the page for one collection, which holds the page still.
      let read: VuePage | undefined;
      const pageOf = (element: Element): VuePage => (read ??= readVue(element.ownerDocument));

      const frames = new Map<Instance, OwnerFrame>();
      const frame = (instance: Instance): OwnerFrame => {
        const held = frames.get(instance);
        if (held !== undefined) return held;
        const made = frameOf(instance);
        frames.set(instance, made);
        const place = vuePlace(instance);
        if (place !== null && !places.some(({ name, file }) => name === place.name && file === place.file)) {
          places.push(place);
        }
        return made;
      };

      return {
        portalsOf: (root: Element): Element[] =>
          pageOf(root).teleports
            .filter((teleported) => isHeldBy(root, teleported))
            .flatMap(({ elements }) => elements),

        provenanceOf: (element: Element): Provenance | undefined => {
          const placed = placeOf(pageOf(element), element);
          if (placed === null) return undefined;
          const createdBy = authorName(placed.author);
          return {
            owners: Array.from(applicationChain(placed.instance), frame),
            ...(createdBy === undefined ? {} : { createdBy }),
          };
        },
      };
    },
  };
}

function absent(subjectId: string): Diagnostic {
  return {
    severity: 'warn',
    code: 'vue-root-absent',
    message:
      `No Vue application was found on, above or under ${subjectId}, and no script the page ` +
      'requested was still arriving, so its components were not read. Set `wiring: false` when ' +
      'Vue does not render these routes.',
  };
}
