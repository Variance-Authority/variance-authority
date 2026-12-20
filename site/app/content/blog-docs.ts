import index from "../../../docs/blog/README.md?raw";
import { listedDocuments, type ListedDocument } from "./listed-docs";

/** Every post, found by its file name, so a post is published by being written. */
const sources = import.meta.glob<string>("../../../docs/blog/*.md", {
  query: "?raw",
  import: "default",
  eager: true,
});

/** The page at `/blog`: what the posts are, and a row for each one. */
export const BLOG_INDEX = {
  source: index,
  sourcePath: "docs/blog/README.md",
} as const;

/** In the order the index lists them. */
export const BLOG_DOCUMENTS: readonly ListedDocument[] = listedDocuments(BLOG_INDEX, sources);

export function blogDocument(slug: string): ListedDocument | undefined {
  return BLOG_DOCUMENTS.find((document) => document.slug === slug);
}
