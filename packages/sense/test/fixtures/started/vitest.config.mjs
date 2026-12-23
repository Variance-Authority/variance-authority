import { withTestSelection } from '@variance-authority/sense/vitest';
import { recording, root } from './settings.mjs';

export default withTestSelection({ root, test: { globals: true, include: ['test/*.case.js'] } }, recording);
