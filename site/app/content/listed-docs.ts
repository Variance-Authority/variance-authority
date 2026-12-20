import { documentTitle } from "./markdown-text";

export interface ListedDocument {
  /** The file name without `.md`, which is the last part of the page's address. */
  readonly slug: string;
  readonly title: string;
  readonly source: string;
  readonly sourcePath: string;
}

/**
 * The pages of one `docs/` folder, in the order its `README.md` links them.
 *
 * `sources` are the folder's files by path, as `import.meta.glob` gives them, so
 * a page is published by being written.
 */
export function listedDocuments(
  index: { readonly source: string; readonly sourcePath: string },
  sources: Readonly<Record<string, string>>,
): readonly ListedDocument[] {
  const folder = index.sourcePath.replace(/README\.md$/, "");
  const row = (slug: string) => index.source.indexOf(`](${slug}.md)`);
  return Object.entries(sources)
    .flatMap(([path, source]) => {
      const slug = /\/([a-z0-9.-]+)\.md$/.exec(path)?.[1];
      return slug ? [{ slug, title: documentTitle(source), source, sourcePath: `${folder}${slug}.md` }] : [];
    })
    .sort((a, b) => row(a.slug) - row(b.slug));
}
