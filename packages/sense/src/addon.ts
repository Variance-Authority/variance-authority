/** The native loader shared with the CommonJS collector. */
import addon from './addon.cjs';

export const { PLATFORMS, native, nativeAvailable, nativeRefusal, refusal, refusalAt } = addon;
