/** The catalog page: the search, the folders and the pictures in them. The notes page has the same search and pictures. */
export const CATALOG_STYLES = `
.va-catalog > form { display: flex; gap: 0.5rem; margin-bottom: 0.75rem; }
.va-catalog input { background: var(--va-sunken); border: 1px solid var(--va-line-firm); border-radius: 7px; color: var(--va-ink); flex: 1; font: inherit; min-width: 0; padding: 0.4rem 0.55rem; }
.va-folder { margin-top: 0.6rem; }
.va-folder .va-folder { border-left: 1px solid var(--va-line-firm); padding-left: 0.9rem; }
.va-folder > summary { cursor: pointer; font-weight: 600; overflow-wrap: anywhere; }
.va-shelf { display: grid; gap: 0.85rem; grid-template-columns: repeat(auto-fill, minmax(min(14rem, 100%), 1fr)); list-style: none; margin: 0.6rem 0; padding: 0; }
.va-shelved { align-content: start; display: grid; font-size: 0.82rem; gap: 0.25rem; min-width: 0; overflow-wrap: anywhere; }
.va-shelved .va-note { font-size: inherit; }
.va-shelf-picture { align-items: center; background: var(--va-sunken); border: 1px solid var(--va-line-firm); border-radius: 7px; display: flex; height: 9rem; justify-content: center; object-fit: contain; width: 100%; }
.va-shelved > button { justify-self: start; }
.va-shelved:has(> .va-concerns) { grid-column: 1 / -1; }
.va-catalog > form select { background: var(--va-sunken); border: 1px solid var(--va-line-firm); border-radius: 7px; color: var(--va-ink); font: inherit; }
.va-notes { display: grid; gap: 0.85rem; list-style: none; margin: 0 0 0.85rem; padding: 0; }
.va-notes > li { align-items: start; display: grid; gap: 0.85rem; grid-template-columns: minmax(0, 14rem) minmax(0, 1fr); overflow-wrap: anywhere; }
.va-pair { display: grid; gap: 0.85rem; grid-template-columns: repeat(2, minmax(0, 1fr)); margin-bottom: 0.85rem; }
.va-pair > section { align-content: start; display: grid; font-size: 0.82rem; gap: 0.35rem; overflow-wrap: anywhere; }
.va-pair h3, .va-pair p { margin: 0; }
.va-pair select { background: var(--va-sunken); border: 1px solid var(--va-line-firm); border-radius: 7px; color: var(--va-ink); font: inherit; max-width: 100%; min-width: 0; padding: 0.35rem; }
.va-pair .va-note { font-size: inherit; }
.va-pair button { justify-self: start; }
.va-pair-alone { max-width: 100%; }
@media (max-width: 40rem) { .va-notes > li { grid-template-columns: minmax(0, 1fr); } }
`;
