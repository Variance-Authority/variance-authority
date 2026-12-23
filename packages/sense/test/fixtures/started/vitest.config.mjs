import { withTestSelection } from '@variance-authority/sense/vitest';
import { recording, root } from './settings.mjs';

// In the order they were registered, as Jest calls them: the recorder's `afterAll` before a test file's own.
const sequence = { hooks: 'list' };

export default withTestSelection({ root, test: { globals: true, include: ['test/*.case.js'], sequence } }, recording);
