// The Vitest pairs the protocol names: where each runs, its test and its source, from the clone's root.
const pair = (project, id, test, source, pkg = '.', config = 'vitest') => ({ project, id, test, source, pkg, config });
export const SUBJECTS = [
  ...['infiniteQueryBehavior', 'retryer', 'utils', 'mutationCache', 'mutationObserver'].map((n) => pair('query', n, `packages/query-core/src/__tests__/${n}.test.tsx`, `packages/query-core/src/${n}.ts`, 'packages/query-core', 'vite')),
  pair('hono', 'request', 'src/request.test.ts', 'src/request.ts'),
  pair('hono', 'jsx-base', 'src/jsx/base.test.tsx', 'src/jsx/base.ts'),
  pair('hono', 'define-handler', 'src/helper/handler/define-handler.test.ts', 'src/helper/handler/define-handler.ts'),
  pair('hono', 'trailing-slash', 'src/middleware/trailing-slash/index.test.ts', 'src/middleware/trailing-slash/index.ts'),
  pair('hono', 'accept', 'src/utils/accept.test.ts', 'src/utils/accept.ts'),
  pair('umami', 'request', 'src/lib/request.test.ts', 'src/lib/request.ts'),
  pair('umami', 'auth', 'src/lib/auth.test.ts', 'src/lib/auth.ts'),
  pair('umami', 'LookupField', 'src/components/input/LookupField.test.tsx', 'src/components/input/LookupField.tsx'),
  pair('umami', 'WebsiteValueComboBox', 'src/components/input/WebsiteValueComboBox.test.tsx', 'src/components/input/WebsiteValueComboBox.tsx'),
  pair('umami', 'flags', 'src/lib/flags.test.ts', 'src/lib/flags.ts'),
  pair('db', 'state', 'packages/db/tests/optimistic-history-oracle.property.test.ts', 'packages/db/src/collection/state.ts', 'packages/db', 'vite'),
];
