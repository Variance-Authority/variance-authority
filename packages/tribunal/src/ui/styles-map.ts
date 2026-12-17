import { MAP_STYLE, PANE_STYLE } from '@variance-authority/report/map';

/** The map page: the sheet `variance view` draws the map with, inside `.va-code-map` and in this surface's colours. */
export const MAP_STYLES = `
.va-page.va-wide { max-width: 100rem; }
.va-code-map { --deep: var(--va-bg); --panel: var(--va-surface); --hairline: var(--va-line-firm); --charcoal: var(--va-info-bg); --ivory: var(--va-ink); --quiet: var(--va-ink-2); --warm: var(--va-ink-3); --orange: var(--va-accent); --green: var(--va-good); --mono: var(--va-mono); margin-top: 1rem;
${PANE_STYLE}${MAP_STYLE}}
`;
