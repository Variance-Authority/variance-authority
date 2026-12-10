import { resolve } from 'node:path';
import { withTestSelection } from '@variance-authority/sense/vitest';

// What each parent's own configuration says: `__DEV__`, the globals, the test glob.
const own = {
  define: { __DEV__: 'true' },
  resolve: { alias: [{ find: /^immer$/, replacement: resolve(process.cwd(), 'src/immer.ts') }] },
  test: {
    globals: true,
    watch: false,
    passWithNoTests: true,
    environment: 'node',
    include: ['**/__tests__/**/*.[jt]s?(x)'],
  },
};
export default process.env.PLAIN === '1' ? own : withTestSelection(own);
