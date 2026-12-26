import { describe, expect, it } from 'vitest';
import { COMPARE_DOCUMENTS } from '../site/app/content/compare-docs';
import { routedDocument } from '../site/app/content/routed-docs';
import { searchCorpus } from '../site/app/content/search-corpus';
import { GET as llms } from '../site/app/llms.txt/route';
import { NAVIGATION_ITEMS } from '../site/app/navigation';
import { GET as sitemap } from '../site/app/sitemap.xml/route';
import { linksIn, PUBLIC_MARKDOWN } from './markdown';

/** A page about another tool is found by a search engine, and by nothing on the site. */
const routes = COMPARE_DOCUMENTS.map(({ slug }) => `/compare/${slug}`);

describe('the pages about other tools', () => {
  it('are each served and in the sitemap', async () => {
    const urls = await sitemap().text();
    expect(routes.length).toBeGreaterThan(0);
    expect(routes.filter((route) => !routedDocument(route) || !urls.includes(`${route}</loc>`))).toEqual([]);
  });

  it('are in no navigation, search or llms.txt', async () => {
    expect(NAVIGATION_ITEMS.filter(({ href }) => href.startsWith('/compare/'))).toEqual([]);
    const found = searchCorpus().filter((entry) => JSON.stringify(entry).includes('"/compare/'));
    expect(found.map(({ title }) => title)).toEqual([]);
    expect(await llms().text()).not.toContain('/compare/');
  });

  it('each say when they were written, before the first section', () => {
    const undated = COMPARE_DOCUMENTS.filter(
      ({ source }) => !/^Written in [A-Z][a-z]+ 20\d\d\b/m.test(source.split(/^## /m)[0]!),
    );
    expect(undated.map(({ sourcePath }) => sourcePath)).toEqual([]);
  });

  it('are linked from no public Markdown page', () => {
    const linking = PUBLIC_MARKDOWN.filter((file) =>
      linksIn(file).some(({ inside }) => inside?.startsWith('docs/compare/')),
    );
    expect(linking).toEqual([]);
  });
});
