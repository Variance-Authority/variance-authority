import { NAVIGATION_ITEMS, navigationItem } from "../navigation";
import { BLOG_INDEX, blogDocument } from "./blog-docs";
import { packageDocument } from "./package-docs";
import { productDocument } from "./product-docs";
import { RELEASE_INDEX, releaseDocument } from "./release-docs";

export interface RoutedDocument {
  readonly source: string;
  readonly sourcePath: string;
}

/**
 * The Markdown a published path reads from.
 *
 * Each page component names its own document directly, which is the clearest
 * thing for a page to do. This answers the same question from the path alone,
 * so the `.md` routes and `llms.txt` can walk `NAVIGATION` without a second
 * table that has to be kept in step with it.
 */
export function routedDocument(path: string): RoutedDocument | undefined {
  const packageName = /^\/reference\/packages\/([^/]+)$/.exec(path)?.[1];
  if (packageName) return packageDocument(packageName);

  if (path === "/releases") return RELEASE_INDEX;
  const release = /^\/releases\/([^/]+)$/.exec(path)?.[1];
  if (release) return releaseDocument(release);

  if (path === "/blog") return BLOG_INDEX;
  const post = /^\/blog\/([^/]+)$/.exec(path)?.[1];
  if (post) return blogDocument(post);

  const slug = productSlug(path);
  return slug ? productDocument(slug) : undefined;
}

function productSlug(path: string): string | undefined {
  if (path === "/docs") return "overview";
  if (path === "/reference/comparison") return "comparison";
  if (path === "/reference/compare-visual-review") return "compare-visual-review";

  const documented = /^\/docs\/([a-z0-9-]+)$/.exec(path);
  if (documented) return navigationItem(path) ? documented[1] : undefined;

  const prefixed = /^\/(start|agents)(?:\/([a-z0-9-]+))?$/.exec(path);
  if (prefixed) {
    const [, section, guide] = prefixed;
    if (!guide) return section === "agents" ? "agents" : "start";
    return `${section === "agents" ? "agent" : "start"}-${guide}`;
  }

  return undefined;
}

/** Where the Markdown behind a published path is served, beside the page. */
export function markdownPath(path: string): string {
  return `${path}/index.md`;
}

/** The Markdown a published path has, if it has any. */
export function markdownAddress(path: string): string | undefined {
  return routedDocument(path) ? markdownPath(path) : undefined;
}

/** The guides published under a section, in publication order. */
export function guidesUnder(section: string): readonly string[] {
  return NAVIGATION_ITEMS.flatMap(({ href }) => {
    const guide = href.startsWith(`${section}/`)
      ? href.slice(section.length + 1)
      : undefined;
    return guide && !guide.includes("/") ? [guide] : [];
  });
}
