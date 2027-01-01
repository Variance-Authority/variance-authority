import { promotionOf } from '@variance-authority/report';
import type { ObservationRecord } from '@variance-authority/report';

type Images = NonNullable<ObservationRecord['images']>;

/** Image paths as an answer prints them, relative to the report: `kind=path`, in the order asked for. */
export function imagePaths(
  images: Images,
  kinds: readonly (keyof Images)[] = Object.keys(images) as (keyof Images)[],
): readonly string[] {
  return kinds.flatMap((kind) => (images[kind] === undefined ? [] : [`${kind}=${images[kind]}`]));
}

/**
 * A subject's reason, and the lines under it for whoever is asked to accept it:
 * the images a changed subject is compared by, or what accepting a new one does.
 *
 * Only for a subject `accept` would take. What a new one adds is in words every
 * new subject shares, so a first run still folds to one line.
 */
export function askedToAccept(observation: ObservationRecord): { readonly because: string; readonly below: readonly string[] } {
  const { verdict, because, images = {} } = observation;
  if (promotionOf(observation).kind !== 'promotable') return { because, below: [] };
  if (verdict === 'new') {
    return { because: `${because}. There is no before image; accepting sets the starting point`, below: [] };
  }
  const paths = imagePaths(images, ['change', 'diff', 'before']);
  return { because, below: paths.length === 0 ? [] : [paths.join(' ')] };
}
