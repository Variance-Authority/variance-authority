import { withTestSelection } from '@variance-authority/sense/vitest';

/** The configuration a child run loads: it records the one suite its checkout declares. */
export default withTestSelection({ test: { globals: true } });
