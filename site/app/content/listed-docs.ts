import { documentTitle } from "./markdown-text";

export interface ListedDocument {
  /** The file name without `.md`, which is the last part of the page's address. */
  readonly slug: string;
  readonly title: string;
  readonly source: string;
  readonly sourcePath: string;
}

/**
 * The pages of one `docs/` folder, such as `docs/compare/`, in the order of
 * `sources`.
 *
 * `sources` are the folder's files by path, as `import.meta.glob` gives them, so
 * a page is published by being written.
 */
export function folderDocuments(
  folder: string,
  sources: Readonly<Record<string, string>>,
): readonly ListedDocument[] {
  return Object.entries(sources).flatMap(([path, source]) => {
    const slug = /\/([a-z0-9.-]+)\.md$/.exec(path)?.[1];
    return slug ? [{ slug, title: documentTitle(source), source, sourcePath: `${folder}${slug}.md` }] : [];
  });
}

/** The pages of a folder that has an index, in the order its `README.md` links them. */
export function listedDocuments(
  index: { readonly source: string; readonly sourcePath: string },
  sources: Readonly<Record<string, string>>,
): readonly ListedDocument[] {
  const row = (slug: string) => index.source.indexOf(`](${slug}.md)`);
  return [...folderDocuments(index.sourcePath.replace(/README\.md$/, ""), sources)]
    .sort((a, b) => row(a.slug) - row(b.slug));
}
