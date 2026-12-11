// compass: variance-authority.report

import type { SubjectRef } from '@variance-authority/core/format';

/**
 * Where a subject comes from, as whoever planned it stated it.
 *
 * Stated, never read off the id: `story:shop-card--sale` is a slug, and the
 * title `Shop/Card` cannot be recovered from it. Every field is absent when
 * nobody stated it.
 */
export interface SubjectOrigin {
  /** Absent on a baseline a test wrote: its key carries names and no kind. */
  readonly kind?: SubjectRef['kind'];
  /** A route's URL without credentials and query, or its path when the run served the page itself. */
  readonly address?: string;
  /** A story's title, or a test's `describe` chain, `/`-separated. */
  readonly title?: string;
  /** The story's or the test's own name under its title. */
  readonly name?: string;
  /** The file that declares the subject, relative to the repository. */
  readonly file?: string;
}

/**
 * The origin in what a plan, a baseline key or a report says, or nothing.
 *
 * A name alone is not an origin, because a route's root is named `index` only
 * to have a file name. Neither is an empty title or file, or an address no
 * server answers.
 */
export function originOf(stated: SubjectOrigin): SubjectOrigin | undefined {
  const address = stated.address === undefined ? undefined : shareable(stated.address);
  const title = stated.title === '' ? undefined : stated.title;
  const file = stated.file === '' ? undefined : stated.file;
  if (address === undefined && title === undefined && file === undefined) return undefined;

  const kind = address === undefined ? stated.kind : 'route';
  const name = address === undefined || title !== undefined ? stated.name : undefined;
  return {
    ...(kind === undefined ? {} : { kind }),
    ...(address === undefined ? {} : { address }),
    ...(title === undefined ? {} : { title }),
    ...(name === undefined ? {} : { name }),
    ...(file === undefined ? {} : { file }),
  };
}

const SERVED = 'http://served.invalid';

/** The part a report may carry: a protected preview takes its token in the credentials or the query. */
function shareable(address: string): string | undefined {
  if (!URL.canParse(address, SERVED)) return undefined;
  const { protocol, origin, pathname, hash } = new URL(address, SERVED);
  if (protocol !== 'http:' && protocol !== 'https:') return undefined;
  return `${origin === SERVED ? '' : origin}${pathname}${hash}`;
}
