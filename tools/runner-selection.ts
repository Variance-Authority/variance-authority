/// <depends path="../packages/sense/src/test-selection/vitest.ts" />
/// <depends path="../packages/sense/src/test-selection/jest.ts" />

/**
 * The line that loads the selection in a configuration a test writes for a child run. The child
 * loads the integration where no import of the test shows it, so this module declares it.
 */
export const VITEST_SELECTION = "import { withTestSelection } from '@variance-authority/sense/vitest';\n";
export const JEST_SELECTION = "const { withTestSelection } = require('@variance-authority/sense/jest');\n";
