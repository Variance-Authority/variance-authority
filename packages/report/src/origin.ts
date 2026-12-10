// compass: variance-authority.report

import { realizes, type SubjectRef } from '@variance-authority/core/format';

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
  /** A route's URL, or its path when the run served the page itself. */
  readonly address?: string;
  /** A story's title, or a test's `describe` chain, `/`-separated. */
  readonly title?: string;
  /** The story's or the test's own name under its title. */
  readonly name?: string;
  /** The file that declares the subject, relative to the repository. */
  readonly file?: string;
}

/**
 * The origin in what a plan or a baseline key says of `subject`, or nothing.
 *
 * A name alone is not an origin, because a route's root is named `index` only
 * to have a file name. Neither is a `file` that is the subject's own id, which
 * is how a plan groups the widths of a subject no file declares.
 */
export function originOf(subject: string, stated: SubjectOrigin): SubjectOrigin | undefined {
  const { kind, address, title, name } = stated;
  if (address !== undefined) return { kind: 'route', address };

  const file = stated.file === undefined || realizes(stated.file, subject) ? undefined : stated.file;
  if (title === undefined && file === undefined) return undefined;
  return {
    ...(kind === undefined ? {} : { kind }),
    ...(title === undefined ? {} : { title }),
    ...(name === undefined ? {} : { name }),
    ...(file === undefined ? {} : { file }),
  };
}
