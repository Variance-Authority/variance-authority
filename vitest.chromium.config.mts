import { onVmForks } from './tools/vm-forks.mts';
import { selectionOf, slice } from './vitest.config.mts';

/** The `chromium` slice and its record. `vitest.config.mts` says what each slice is for. */
export default onVmForks(slice('chromium'), selectionOf('chromium'));
