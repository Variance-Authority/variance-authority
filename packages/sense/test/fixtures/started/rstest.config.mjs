import { withTestSelection } from '@variance-authority/sense/rstest';
import { recording, root } from './settings.mjs';

export default withTestSelection({ root, globals: true, include: ['test/*.case.js'] }, recording);
