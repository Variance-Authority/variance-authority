/**
 * The bar over every page: one line, one height, at every width.
 *
 * It is the one thing on the surface that must not move between pages, so nothing
 * in it wraps. Where the parts outgrow a narrow screen they scroll inside the bar.
 */
export const SITE_STYLES = `
.va-site { align-items: center; background: var(--va-surface); border-bottom: 1px solid var(--va-line); display: flex; flex: none; gap: 1rem; height: 3rem; padding: 0 1rem; }
.va-brand { color: var(--va-ink); flex: none; }
.va-site nav { align-self: stretch; display: flex; flex: 1; gap: 1.25rem; min-width: 0; overflow-x: auto; scrollbar-width: none; }
.va-site nav a { align-items: center; border-bottom: 2px solid transparent; border-top: 2px solid transparent; color: var(--va-ink-2); display: flex; flex: none; font-size: 0.88rem; text-decoration: none; }
.va-site nav a:hover { color: var(--va-ink); }
.va-site nav a[aria-current] { border-bottom-color: var(--va-accent); color: var(--va-ink); font-weight: 600; }
.va-site nav a:focus-visible { outline-offset: -2px; }
.va-site > .va-mode { flex: none; }

@media (max-width: 34rem) {
  .va-site { gap: 0.6rem; padding: 0 0.75rem; }
  .va-site nav { gap: 0.7rem; }
  .va-site nav a { font-size: 0.82rem; }
  .va-site > .va-mode { font-family: inherit; letter-spacing: 0; padding: 0.25rem 0; text-transform: none; }
  .va-site-why { display: none; }
}

@media (max-width: 24rem) {
  .va-site { gap: 0.5rem; }
  .va-site nav { gap: 0.45rem; }
  .va-site nav a { font-size: 0.8rem; }
}
`;
