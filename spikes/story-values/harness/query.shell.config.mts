import { basename } from 'node:path';
import { withTestSelection } from '@variance-authority/sense/vitest';

// The settings of packages/query-core and packages/query-persist-client-core at
// the five parents, with type tests off and the recording on.
const conditions = ['@tanstack/custom-condition'];
const own = {
  resolve: { conditions },
  environments: { ssr: { resolve: { conditions } } },
  test: {
    dir: './src',
    watch: false, include: ['**/__tests__/**/*.checks.ts?(x)'],
    restoreMocks: true,
    ...(basename(process.cwd()) === 'query-core' ? { environment: 'jsdom' } : {}),
  },
};
export default process.env.PLAIN === '1' ? own : withTestSelection(own);
