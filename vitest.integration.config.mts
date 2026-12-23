import { onVmForks } from './tools/vm-forks.mts';
import { selectionOf, slice } from './vitest.config.mts';

/** The `integration` slice and its record. `vitest.config.mts` says what each slice is for. */
export default onVmForks(slice('integration'), selectionOf('integration'));
