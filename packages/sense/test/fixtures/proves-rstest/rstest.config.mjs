import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { declaredSuites } from '@variance-authority/sense/test-selection';
import { withTestSelection } from '@variance-authority/sense/rstest';

const root = fileURLToPath(new URL('.', import.meta.url));
const source = resolve(root, 'src');
// The fixture records as the repository's first suite, into whichever cache the run is given.
const suite = declaredSuites(resolve(root, '../../../../..'))?.[0]?.name;

export default withTestSelection(
  { root, include: ['test/*.case.ts'] },
  { ...(suite === undefined ? {} : { suite }), include: (file) => file.startsWith(source) },
);
