import type { TestCoverage } from '@variance-authority/sense/coverage';

/** One shard: a single whole observation, and `CartCard` entered by it alone. */
export function shardOf(observer: string, commit: string | undefined = 'c0ffee'): TestCoverage {
  return {
    version: 3,
    instrumentation: 'fixture',
    ...(commit === undefined ? {} : { commit }),
    tests: [{ file: observer, complete: true, preconditions: [] }],
    modules: [
      {
        file: 'app/src/components/CartCard.tsx',
        sourceDigest: 'source:cart',
        instrumented: true,
        blocks: [
          {
            ordinal: 0,
            kind: 'module',
            digest: 'block:0',
            name: 'CartCard',
            path: 'module',
            startLine: 1,
            endLine: 80,
            source: true,
            testFiles: [observer],
          },
        ],
      },
    ],
  };
}
