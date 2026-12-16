import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { documentTitle } from '../site/app/content/markdown-text';
import { siteHref } from '../site/app/content/markdown-links';
import { RELEASE_DOCUMENTS, RELEASE_INDEX } from '../site/app/content/release-docs';
import { routedDocument } from '../site/app/content/routed-docs';
import { ROOT } from './markdown.js';
import { absoluteLinks, changesBetween, entriesIn, fromPage, headline, span } from './release-notes.mjs';

/**
 * The release pages, and the tool their facts come from.
 *
 * A page is published by being written, so the one thing a writer can forget is
 * the row that leads to it.
 */
const rows = [...RELEASE_INDEX.source.matchAll(/^\| \[(\d+\.\d+)\]\(([^)]+)\) \| (.+?) \| (.+?) \|$/gm)];

describe('the release pages', () => {
  it('are all listed, newest first, under the title each one has', () => {
    expect(RELEASE_DOCUMENTS.length).toBeGreaterThan(0);
    expect(rows.map(([, version, target, gives]) => [version, target, `${version}: ${gives}`])).toEqual(
      RELEASE_DOCUMENTS.map(({ version, title }) => [version, `${version}.md`, title]),
    );
  });

  it('are served where the list links to', () => {
    for (const [, version, target] of rows) {
      const href = siteHref(target!, RELEASE_INDEX.sourcePath);
      expect(href).toBe(`/releases/${version}`);
      expect(routedDocument(href)?.sourcePath).toBe(`docs/releases/${version}.md`);
    }
    expect(siteHref('releases/README.md', 'docs/README.md')).toBe('/releases');
  });

  it.each(RELEASE_DOCUMENTS.map((page) => [page.version, page] as const))(
    '%s ends with its date and the changes it was chosen from',
    (version, { source }) => {
      const date = rows.find(([, row]) => row === version)![4]!;
      const closing = source.split(/^---$/m).at(-1)!;
      expect(closing).toContain(`${version}.`);
      expect(closing).toContain(`released ${date}`);
      expect(closing).toContain(`/releases/tag/%40variance-authority%2Fcli%40${version}.`);
      expect(documentTitle(source).startsWith(`${version}: `)).toBe(true);
    },
  );
});

describe('what a release is written from', () => {
  const changelog = readFileSync(join(ROOT, 'packages/cli/CHANGELOG.md'), 'utf8');

  it('reads an entry with its whole body, its commit and its kind', () => {
    const text = '## 0.2.0\n\n### Minor Changes\n\n- abc1234: A headline\n\n  The body.\n\n- No commit\n\n## 0.1.0\n';
    expect(entriesIn(text)).toEqual([
      { version: '0.2.0', kind: 'minor', commit: 'abc1234', text: 'A headline\n\nThe body.' },
      { version: '0.2.0', kind: 'minor', commit: undefined, text: 'No commit' },
    ]);
    expect(entriesIn(changelog).length).toBeGreaterThan(0);
  });

  it('counts what was never published in the next version that was', () => {
    const published = ['0.1.0', '0.10.0', '0.2.0', '0.2.1'];
    expect(span('0.10', published)).toEqual({ covered: ['0.10.0'], after: '0.2.1' });
    expect(span('0.2', published)).toEqual({ covered: ['0.2.0', '0.2.1'], after: '0.1.0' });
    expect(span('0.1.0', published).after).toBeUndefined();
    expect(() => span('0.3', published)).toThrow('0.3 was never published');

    const log = '## 0.10.0\n\n### Patch Changes\n\n- c: c\n\n## 0.9.0\n\n### Minor Changes\n\n- b\n\n## 0.2.1\n\n### Patch Changes\n\n- a\n';
    expect(changesBetween([{ name: 'cli', text: log }, { name: 'sense', text: log }], '0.2.1', '0.10.0')
      .map(({ version, text, packages }) => [version, text, packages])).toEqual([
      ['0.9.0', 'b', ['cli', 'sense']],
      ['0.10.0', 'c: c', ['cli', 'sense']],
    ]);
  });

  it('names a change by its first sentence, and not by a dot inside a name', () => {
    expect(headline('`variance.config.json` is read. Then more.')).toBe('`variance.config.json` is read');
    expect(headline('A headline\nthat wraps\n\nA body.')).toBe('A headline that wraps');
  });

  it('takes the lead and the upgrade section of a page, with links GitHub can open', () => {
    const page = '# 0.2: T\n\nThe lead.\n\n## A\n\nText.\n\n## Before you upgrade\n\n- See [view](../view.md).\n\n---\n\n0.2.0\n';
    const { lead, upgrade } = fromPage(page);
    expect(lead).toBe('The lead.');
    expect(absoluteLinks(upgrade!)).toBe(
      '- See [view](https://github.com/Variance-Authority/variance-authority/blob/main/docs/view.md).',
    );
  });
});
