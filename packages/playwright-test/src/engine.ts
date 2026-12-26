/** Which engine a page is open in. Playwright is asked here and nowhere else in this package. */

import type { BrowserContext, Page } from '@playwright/test';
import type { BrowserEngine } from '@variance-authority/playwright/renderer';

/** The engine `context` runs in. Absent when Playwright names no browser for it, as for Electron and Android. */
export function engineNameOf(context: BrowserContext): BrowserEngine | undefined {
  return context.browser()?.browserType().name() as BrowserEngine | undefined;
}

/** The engine and version `page` runs in, as an identity records them. */
export function engineOf(page: Page): string {
  const context = page.context();
  return `${engineNameOf(context) ?? 'browser'}@${context.browser()?.version() ?? 'unknown'}`;
}
