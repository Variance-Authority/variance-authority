import index from "../../../docs/blog/README.md?raw";
import { documentTitle } from "./markdown-text";

/** Every post, found by its file name, so a post is published by being written. */
const sources = import.meta.glob<string>("../../../docs/blog/*.md", {
  query: "?raw",
  import: "default",
  eager: true,
});

export interface BlogDocument {
  readonly slug: string;
  readonly title: string;
  readonly source: string;
  readonly sourcePath: string;
}

/** The page at `/blog`: what the posts are, and a row for each one. */
export const BLOG_INDEX = {
  source: index,
  sourcePath: "docs/blog/README.md",
} as const;

/** In the order the index lists them. */
export const BLOG_DOCUMENTS: readonly BlogDocument[] = Object.entries(sources)
  .flatMap(([path, source]) => {
    const slug = /\/([a-z0-9-]+)\.md$/.exec(path)?.[1];
    return slug
      ? [{ slug, title: documentTitle(source), source, sourcePath: `docs/blog/${slug}.md` }]
      : [];
  })
  .sort((a, b) => index.indexOf(`(${a.slug}.md)`) - index.indexOf(`(${b.slug}.md)`));

export function blogDocument(slug: string): BlogDocument | undefined {
  return BLOG_DOCUMENTS.find((document) => document.slug === slug);
}
