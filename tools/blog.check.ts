import { describe, expect, it } from 'vitest';
import { siteHref } from '../site/app/content/markdown-links';
import { BLOG_DOCUMENTS, BLOG_INDEX } from '../site/app/content/blog-docs';
import { routedDocument } from '../site/app/content/routed-docs';

/** A post is published by being written, so what its author can forget is its row. */
const rows = [...BLOG_INDEX.source.matchAll(/^\| \[(.+?)\]\(([a-z0-9-]+)\.md\) \| .+ \|$/gm)];

describe('the blog posts', () => {
  it('are all listed, under the title each one has', () => {
    expect(BLOG_DOCUMENTS.length).toBeGreaterThan(0);
    expect(rows.map(([, title = '', slug]) => [slug, title.replaceAll('`', '')])).toEqual(BLOG_DOCUMENTS.map(({ slug, title }) => [slug, title]));
  });

  it('are served where the list links to', () => {
    for (const [, , slug] of rows) {
      const href = siteHref(`${slug}.md`, BLOG_INDEX.sourcePath);
      expect(href).toBe(`/blog/${slug}`);
      expect(routedDocument(href)?.sourcePath).toBe(`docs/blog/${slug}.md`);
    }
  });

  it.each(BLOG_DOCUMENTS.map((post) => [post.slug, post.source] as const))(
    '%s says where its mechanism stops working, what to try, and how and when it was run',
    (_, source) => {
      expect(source).toMatch(/^## Where it stops working$/m);
      expect(source).toMatch(/^## Try it$/m);
      expect(source).toMatch(/^## How this was run\n\nRun (?:on|in) .*20\d\d/m);
    },
  );
});
