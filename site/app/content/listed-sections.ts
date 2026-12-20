import { BLOG_INDEX, blogDocument } from "./blog-docs";
import { RELEASE_INDEX, releaseDocument } from "./release-docs";
import type { RoutedDocument } from "./routed-docs";

/**
 * The sections whose pages are the files of one `docs/` folder, listed by its
 * `README.md`: the index at `route`, and each page one level under it.
 */
export const LISTED_SECTIONS = [
  { route: "/blog", label: "Blog", index: BLOG_INDEX, page: blogDocument },
  { route: "/releases", label: "Releases", index: RELEASE_INDEX, page: releaseDocument },
] as const;

/** The listed section a path is the index of, or a page in. */
export function listedSection(path: string): (typeof LISTED_SECTIONS)[number] | undefined {
  return LISTED_SECTIONS.find(({ route }) => path === route || path.startsWith(`${route}/`));
}

/** The Markdown behind a path in a listed section. */
export function listedDocument(path: string): RoutedDocument | undefined {
  const section = listedSection(path);
  if (!section) return undefined;
  if (path === section.route) return section.index;
  const name = path.slice(section.route.length + 1);
  return name.includes("/") ? undefined : section.page(name);
}

/** Where a repository path in a listed section's folder is served, published or not. */
export function listedRoute(repositoryPath: string): string | undefined {
  for (const { route, index } of LISTED_SECTIONS) {
    const folder = index.sourcePath.replace(/README\.md$/, "");
    if (!repositoryPath.startsWith(folder)) continue;
    const name = /^([^/]+)\.md$/.exec(repositoryPath.slice(folder.length))?.[1];
    return name === undefined ? undefined : name === "README" ? route : `${route}/${name}`;
  }
  return undefined;
}
