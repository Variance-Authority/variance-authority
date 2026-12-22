import { onSharedModules } from './tools/shared-modules.mts';
import { selectionOf, slice } from './vitest.config.mts';

/** The `integration` slice and its record. `vitest.config.mts` says what each slice is for. */
export default onSharedModules(slice('integration'), selectionOf('integration'));
