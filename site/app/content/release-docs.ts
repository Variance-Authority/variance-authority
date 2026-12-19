import index from "../../../docs/releases/README.md?raw";
import { listedDocuments, type ListedDocument } from "./listed-docs";

/**
 * Every release page, found by its file name.
 *
 * `docs/releases/<x.y>.md` is the page of one minor line. They are found rather
 * than imported one by one, so a release is published by writing its page.
 */
const sources = import.meta.glob<string>("../../../docs/releases/*.*.md", {
  query: "?raw",
  import: "default",
  eager: true,
});

export interface ReleaseDocument extends Omit<ListedDocument, "slug"> {
  /** The minor line the page covers, such as `0.36`. */
  readonly version: string;
}

/** The page at `/releases`: what a version number promises, and every release. */
export const RELEASE_INDEX = {
  source: index,
  sourcePath: "docs/releases/README.md",
} as const;

/** In the order the index lists them, which is newest first. */
export const RELEASE_DOCUMENTS: readonly ReleaseDocument[] = listedDocuments(RELEASE_INDEX, sources)
  .map(({ slug: version, ...page }) => ({ version, ...page }));

export function releaseDocument(version: string): ReleaseDocument | undefined {
  return RELEASE_DOCUMENTS.find((document) => document.version === version);
}
