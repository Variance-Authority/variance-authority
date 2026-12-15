import type { SubjectOrigin } from '@variance-authority/report';

/**
 * Where a subject sits in the catalog, from the origin that was *stated*: an id
 * is never read for a place, because `story:shop-card--sale` does not say
 * whether the title was `Shop/Card`.
 */

/** The parts of the catalog, in the order the page draws them. */
export const SECTIONS = ['story', 'route', 'file', 'none'] as const;

export type CatalogSection = (typeof SECTIONS)[number];

export interface CatalogPlace {
  readonly section: CatalogSection;
  /** The folders the subject is under, outermost first. */
  readonly path: readonly string[];
}

/**
 * Between two folders of a stored place. Lower than any character a title or a
 * file name holds, so rows sorted by the text are sorted as a tree: with `/`,
 * `Card list` would sort into the middle of `Card/…`.
 */
const WITHIN = '\u0001';

/** Split as Storybook splits a title: `Shop / Card` is `Card` in `Shop`. */
const parts = (text: string): readonly string[] => text.trim().split(/\s*\/\s*/).filter((part) => part !== '');

/** A story under its title, a route under its path, anything else under its file. */
export function placeOf(origin: SubjectOrigin | undefined): CatalogPlace {
  if (origin === undefined) return { section: 'none', path: [] };
  const { kind, address, title = '', file = '' } = origin;
  if (address !== undefined) return { section: 'route', path: parts(pathOf(address)) };
  if (kind === 'story' && title !== '') return { section: 'story', path: parts(title) };
  return { section: 'file', path: [...parts(file), ...parts(title)] };
}

/** An address's path, its fragment included: a hash router's pages differ only there. */
function pathOf(address: string): string {
  const { pathname, hash } = new URL(address, 'http://catalog.invalid');
  return `${pathname}${hash}`;
}

export function placeText({ section, path }: CatalogPlace): string {
  return [String(SECTIONS.indexOf(section)), ...path].join(WITHIN);
}

export function placeFrom(stored: string): CatalogPlace {
  const [section, ...path] = stored.split(WITHIN);
  return { section: SECTIONS[Number(section)] ?? 'none', path };
}
