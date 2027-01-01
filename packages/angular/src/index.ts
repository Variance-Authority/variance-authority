/**
 * `@variance-authority/angular` — the components behind a live DOM node.
 *
 * Reads what Angular leaves in a development page for its own developer tools.
 * There is no `import '@angular/core'` anywhere in `src`, so it cannot pin or
 * conflict with the application's Angular.
 */

export { angularAdapter } from './adapter.js';
