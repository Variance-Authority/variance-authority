// compass: variance-authority.reach
import type { Handed, StoryEntry } from '@variance-authority/sense/story';

/**
 * The stories `variance grow --function` reads in its Values tests, through
 * the mock each test file sets on `@variance-authority/sense/story`: it loads
 * this module from the mock, so it imports nothing that loads the mocked one.
 */

export const CHARGE = 'packages/a/src/charge.ts';

/** The stories the checkout holds, by case, each a list of `handed` notes said at `charge`'s stop. */
export const told = { stories: new Map<string, readonly string[]>(), untaped: 0, unnoted: new Map<string, number>() };

export const listStories = (): StoryEntry[] => [...told.stories.keys()].map((key) => {
  const [file, name] = key.split('\0') as [string, string];
  return { path: key, file, name, visits: 1 };
});

/** What each story says `charge`, at line 1, was handed: every note said at its stop. */
export const readHanded = (_root: string, path: string): Handed => ({
  partial: told.untaped > 0 || (told.unnoted.get(path) ?? 0) > 0,
  unordered: new Set(),
  handed: new Map([[`${CHARGE}\0charge\0${1}`, (told.stories.get(path) ?? []).filter((said) => said.startsWith('handed ') || said.startsWith('returned '))]]),
});
