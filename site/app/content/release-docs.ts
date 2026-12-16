import index from "../../../docs/releases/README.md?raw";
import { documentTitle } from "./markdown-text";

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

export interface ReleaseDocument {
  /** The minor line the page covers, such as `0.36`. */
  readonly version: string;
  readonly title: string;
  readonly source: string;
  readonly sourcePath: string;
}

/** The page at `/releases`: what a version number promises, and every release. */
export const RELEASE_INDEX = {
  source: index,
  sourcePath: "docs/releases/README.md",
} as const;

/** Newest first. */
export const RELEASE_DOCUMENTS: readonly ReleaseDocument[] = Object.entries(sources)
  .flatMap(([path, source]) => {
    const version = /\/(\d+\.\d+)\.md$/.exec(path)?.[1];
    return version
      ? [{ version, title: documentTitle(source), source, sourcePath: `docs/releases/${version}.md` }]
      : [];
  })
  .sort((a, b) => later(b.version, a.version));

function later(a: string, b: string): number {
  const [left, right] = [a, b].map((version) => version.split(".").map(Number));
  return left![0]! - right![0]! || left![1]! - right![1]!;
}

export function releaseDocument(version: string): ReleaseDocument | undefined {
  return RELEASE_DOCUMENTS.find((document) => document.version === version);
}
