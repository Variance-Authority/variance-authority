import { withTestSelection } from '@variance-authority/sense/vitest';

/** The configuration a shard's start loads in the checkout at `root`: it places what the change selects, and records nothing. */
export default (root: string) => withTestSelection({}, { root, suite: 'unit', record: false });
