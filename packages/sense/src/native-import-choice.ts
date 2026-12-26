/** Which test files the imports choose, as the addon answers it (`native/src/import_choice_napi.rs`). */

import type { ImportsChose, ImportsWalked } from './test-selection/import-choice.js';

/** The addon's choice by imports. */
export interface NativeImportChoice {
  chooseByImports?(walked: ImportsWalked): ImportsChose;
}
