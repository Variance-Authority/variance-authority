// compass: variance-authority.reach
import type { Route, StoryEntry } from '@variance-authority/sense/story';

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

export const readRoute = (_root: string, path: string): Route => ({
  file: path.split('\0')[0]!,
  name: path.split('\0')[1]!,
  before: [],
  route: [{
    repeat: [{
      token: {
        place: { file: CHARGE, name: 'charge', kind: 'function', at: `${CHARGE}#charge/entry`, startLine: 1, endLine: 6 },
        entered: 1,
        arms: [],
        said: told.stories.get(path) ?? [],
      },
    }],
    times: 1,
  }],
  files: [CHARGE],
  unresolved: [],
  untaken: [],
  untaped: told.untaped,
  ...(told.unnoted.has(path) ? { unnoted: told.unnoted.get(path)! } : {}),
  interleaved: 0,
});
