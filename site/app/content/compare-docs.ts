import { documentTitle } from "./markdown-text";
import type { ListedDocument } from "./listed-docs";

/**
 * One page for each tool a reader may be searching for, found by its file name.
 *
 * The folder has no index, and no page links into it: a reader arrives from a
 * search engine, which finds the pages through the sitemap.
 */
const sources = import.meta.glob<string>("../../../docs/compare/*.md", {
  query: "?raw",
  import: "default",
  eager: true,
});

export const COMPARE_DOCUMENTS: readonly ListedDocument[] = Object.entries(sources)
  .flatMap(([path, source]) => {
    const slug = /\/([a-z0-9-]+)\.md$/.exec(path)?.[1];
    return slug ? [{ slug, title: documentTitle(source), source, sourcePath: `docs/compare/${slug}.md` }] : [];
  })
  .sort((a, b) => (a.slug < b.slug ? -1 : 1));

export function compareDocument(slug: string): ListedDocument | undefined {
  return COMPARE_DOCUMENTS.find((document) => document.slug === slug);
}
