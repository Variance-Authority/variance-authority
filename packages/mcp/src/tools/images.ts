import { promotionOf } from '@variance-authority/report';
import type { ObservationRecord } from '@variance-authority/report';

type Images = NonNullable<ObservationRecord['images']>;

/** Image paths as an answer prints them, relative to the report: `kind=path`, in the order asked for. */
export function imagePaths(
  images: Images,
  kinds: readonly (keyof Images)[] = Object.keys(images) as (keyof Images)[],
): string {
  return kinds.flatMap((kind) => (images[kind] === undefined ? [] : [`${kind}=${images[kind]}`])).join(' ');
}

/** What a reviewer compares a changed subject by: the change sheet first, and nothing for any other verdict. */
export function comparedBy({ verdict, images }: ObservationRecord): string {
  return verdict !== 'changed' || images === undefined ? '' : imagePaths(images, ['change', 'diff', 'before']);
}

/**
 * The reason a new subject gives, and what accepting it does.
 *
 * Said only where `accept` would take the subject, and in words every new
 * subject shares, so a first run still folds to one line.
 */
export function firstAccept(observation: ObservationRecord): string {
  return observation.verdict === 'new' && promotionOf(observation).kind === 'promotable'
    ? `${observation.because}. There is no before image; accepting sets the starting point`
    : observation.because;
}
