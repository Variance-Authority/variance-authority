/** Which test files the imports choose, as the addon answers it (`native/src/import_choice_napi.rs`). */

import type { ImportsChose, ImportsWalked, UnrecordedTests } from './test-selection/import-choice.js';

/** The addon's choice by imports, and its verdict on inserted text (`native/src/select_record_erased.rs`). */
export interface NativeImportChoice {
  chooseByImports?(walked: ImportsWalked): ImportsChose;
  unrecordedByImports?(files: string[], held: string[], reached: string[]): UnrecordedTests;
  bindsOnly?(added: string): boolean;
}
