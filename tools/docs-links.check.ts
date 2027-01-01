import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SOURCE, commentsOf } from './comments.js';
import { INTO_GITHUB, MARKDOWN, PUBLIC_MARKDOWN, ROOT, lineOf, linksIn, prose } from './markdown.js';

/**
 * Where the documentation points, checked against what is there.
 *
 * Prose does not rot at random. It rots wherever it names something the compiler
 * also names, because the compiler renames things and the prose does not follow.
 * These four rules cover the names that are *addresses* — a link, a path, a
 * `file:line` — and every one of them is `existsSync` and a regex. Nothing here
 * parses TypeScript, and nothing here should ever need to.
 *
 * Two corpora, one standard. A comment is documentation that happens to sit at
 * the line it explains; it names paths for the same reason a page does and loses
 * them to the same renames. Holding only markdown to this was never a decision —
 * it was `git ls-files '*.md'` being the whole of the corpus — and the
 * `tools/*.test.ts` rename left eight dangling paths on the other side of it, in
 * workflows, shell scripts and docblocks, while the same commands quoted in
 * `docs/context/journal/0002-fiber-provenance.md` stayed right because those
 * were checked. Seven came out of a hand audit. The eighth is the argument: a
 * hand audit is the mechanism this file exists to replace.
 */

/** Top-level directories that make a backticked path a claim about this repository. */
const REPO_DIRS = ['packages/', 'examples/', 'cases/', 'docs/', 'tools/', 'docker/', '.github/', '.agents/'];

/**
 * Paths and references that name something outside this repository.
 *
 * Listed with the reason rather than inferred from a pattern, so that adding one
 * is a decision somebody made rather than a hole that opened.
 */
const FOREIGN: Readonly<Record<string, string>> = {
  'tests/home.spec.ts': "an incumbent's spec file, quoted from its output",
  'src/shapes/props.ts': "a reader's own module, quoted from a sample answer of uses",
  'src/shapes/use.ts': "a reader's own module, quoted from a sample answer of uses",
  'src/shapes/fit.ts': "a reader's own module, quoted from a sample answer of uses",
  'src/pay.ts': "a reader's own module, quoted from a sample note of `variance hook`",
  'src/page.ts': "a reader's own module, quoted from a sample answer of symbol --line",
  'src/session.ts': "a reader's own module, quoted from a sample answer of symbol --line",
  'src/legacy.ts': "a reader's own module, quoted from a sample answer of symbol --line",
  'announcement.spec.mjs': "Playwright's list reporter naming a spec relative to its testDir, quoted from a run",
  'cart.spec.ts': "a reader's own spec file, quoted from a transcript about it",
  'tests/checkout.spec.ts': "a reader's own spec file, quoted from a watcher transcript",
  'tests/cart.spec.ts': "a reader's own spec file, quoted from a watcher transcript",
  'tests/create-event.spec.ts': "a reader's own spec file, quoted from a sample answer of not-run",
  'src/checkout/CartSummary.tsx': "a reader's own component, quoted from a sample report",
  'src/ds.tsx': "a reader's own design-system module, quoted from a sample answer",
  'packages/core/dist/hash.js': 'a build artifact named in a quoted bundler error',
  'src/todo/TodoFooter.tsx': "a reader's own component, quoted from a sample answer",
  'src/ds/ChipGroup.tsx': "a reader's own component, quoted from a sample answer",
  'src/dispatch/CarrierPicker.tsx': "a reader's own component, quoted from a sample answer",
  'src/dispatch/PickupWindow.tsx': "a reader's own component, quoted from a sample answer",
  'src/checkout/Stack.tsx': "a reader's own component, quoted from a sample answer",
  'src/checkout/total.test.ts': "a reader's own test file, quoted from a sample answer",
  'src/app/cart.tsx': "a reader's own component, quoted from a sample answer",
  'src/pricing/apply-discount.ts': "a reader's own module, quoted from sample answers of proves and concurrent",
  'src/pricing/coupons.ts': "a reader's own module, quoted from a sample answer of grow",
  'src/checkout/total.ts': "a reader's own module, quoted from a sample review",
  'cart.test.ts': "a reader's own test file, quoted from a sample test story",
  'src/Checkout.tsx': "a reader's own component, quoted from a sample role check",
  'src/testing/users.ts': "a reader's own fixture module, quoted from a sample role check",
  'src/format.ts': "a reader's own module, quoted from a sample role check",
  'libs/alpha/src/config.ts': "a reader's own module, quoted from a sample answer of a name",
  'libs/kit/src/config.ts': "a reader's own module, quoted from a sample answer of a name",
  'libs/beta-kit/src/config.ts': "a reader's own module, quoted from a sample answer of a name",
  'src/app/form.js': "a module of cases/test-claims-case, named from that case's own checkout in a sample answer of test-claims",
  'src/app/http.js': "a module of cases/test-claims-case, named from that case's own checkout in a sample answer of test-claims",
  'src/app/session.js': "a module of cases/test-claims-case, named from that case's own checkout in a sample answer of test-claims",
  'src/app/validate.js': "a module of cases/test-claims-case, named from that case's own checkout in a sample answer of test-claims",
  'libs/gamma/src/config.ts': "a reader's own module, quoted from a sample answer of a name",
  'cart.ts': "a reader's own module, quoted from a sample test story",
  'price.ts': "a reader's own module, quoted from a sample test story",
  'checkout.mjs': "a reader's own module, quoted from a sample answer of ran --story",
  'pricing.mjs': "the reader's module in the source tutorial, quoted from its answer",
  'receipt.mjs': "the reader's module in the source tutorial, quoted from its answer",
  'format.ts': "a reader's own module, quoted from a sample test story",
  'packages/price/src/index.ts': "a reader's own module, quoted from a sample answer of symbol",
  'theme.tsx': "a reader's own component, quoted from a sample test story",
  'panel.tsx': "a reader's own component, quoted from a sample test story",
  'src/cart.ts': "a reader's own module, quoted from a sample comparison of readings",
  'src/store.js': "a reader's own store, quoted from the test-driven amplifier example",
  'src/thread.ts': "a reader's own module, quoted from the quadratic complexity example",
  'src/thread.test.ts': "a reader's own test file, quoted from the quadratic complexity example",
  'src/pairs.js': "a reader's own module, quoted from a sample answer of --growth",
  'src/shop.js': "the page script of the recorder's visited-paths fixture, quoted from its answer",
  'checkout.ts': "a reader's own module, quoted from a sample test story",
  'src/cart/checkout.ts': "a reader's own module, quoted from a sample test composition",
  'src/cart/total.ts': "a reader's own module, quoted from a sample test composition",
  'src/checkout.ts': "a reader's own module, quoted from a sample comparison of readings",
  'src/price.ts': "a reader's own module, quoted from a sample comparison of readings",
  'src/env.ts': "a reader's own module, quoted from a sample tech-stack answer",
  'src/mode.ts': "a reader's own module, quoted from a sample isolator warning",
  'apps/app/src/checkout.ts': 'the workspace ask-packages-deep.test.ts builds, quoted from its answers',
  'apps/app/src/total.ts': 'the workspace ask-packages-deep.test.ts builds, quoted from its answers',
  'packages/lib/src/internal/math.ts': 'the workspace ask-packages-deep.test.ts builds, quoted from its answers',
  'packages/lib/src/other.ts': 'the workspace ask-uses-namesakes.test.ts builds, quoted from its answers',
  'packages/second/src/index.ts': 'the workspace ask-uses-namesakes.test.ts builds, quoted from its answers',
  'packages/kit/src/money/rates.ts': 'the workspace ask-passed-on.test.ts builds, quoted from its answers',
  'packages/kit/src/money/tax.ts': 'the workspace ask-packages.fixture.ts builds, quoted from an answer of ask-passed-on.test.ts',
  'apps/app/src/hello.ts': 'the workspace ask-packages.fixture.ts builds, quoted from an answer of ask-uses-in-package.test.ts',
  'save-bar.tsx': "a reader's own component, quoted from a sample test story",
  'packages/query-core/src/hydration.ts': "TanStack Query's own module, named by the case study",
  'packages/query-core/src/index.ts': "TanStack Query's own module, named by the case study",
  'packages/query-core/src/query.ts': "TanStack Query's own module, named by the case study",
  'packages/query-devtools/src/contexts/PiPContext.tsx': "TanStack Query's own module, named by the case study",
  'packages/zod/src/v4/locales/ru.ts': "Zod's own module, named by the case study",
  'packages/resolution/attw.test.ts':
    'a test file in the Zod fork, named for why the record will not speak for it',
  'packages/docs/content/api.mdx': 'a file in the Zod fork, read by one of its tests through `fs`',
  'test/total.test.ts': "a reader's own test file, quoted from a sample answer about case preconditions",
  'test/refund.test.ts': "a reader's own test file, quoted from a sample answer about case preconditions",
  'test/flags.ts': "a reader's own test helper, quoted from a sample answer about case preconditions",
  'test/prices.ts': "a reader's own test helper, quoted from a sample answer about case preconditions",
  'src/flags.ts': "a reader's own module, quoted from a sample answer about case preconditions",
  'test/cleanup.test.ts': "a reader's own test file, quoted from a sample warning about case preconditions",
  'test/misplaced.test.ts': "a reader's own test file, quoted from a sample error about case preconditions",
  'shop.js': "a reader's own page script, quoted from a watcher's listing of one click",
  'pricing.js': "a reader's own server module, quoted from a watcher's listing of one click",
};


describe('every link resolves', () => {
  const slug = (heading: string): string =>
    heading
      .toLowerCase()
      .replace(/`/g, '')
      .replace(/[^\w\- ]/g, '')
      .trim()
      .replace(/ /g, '-');

  const headings = (file: string): ReadonlySet<string> => {
    const found = new Set<string>();
    let fenced = false;

    for (const line of readFileSync(file, 'utf8').split('\n')) {
      if (/^\s*```/.test(line)) fenced = !fenced;
      else if (!fenced) {
        const heading = /^#{1,6}\s+(.*)$/.exec(line);
        if (heading !== null) found.add(slug(heading[1]!));
      }
    }
    return found;
  };

  it.each(MARKDOWN)('%s', (file) => {
    const broken: string[] = [];

    for (const { target, line, inside, anchor } of linksIn(file)) {
      if (inside === undefined) continue;

      const resolved = join(ROOT, inside);
      if (!existsSync(resolved)) {
        broken.push(`${file}:${line} → ${target}`);
        continue;
      }
      if (anchor === undefined) continue;

      const document = statSync(resolved).isDirectory() ? join(resolved, 'README.md') : resolved;
      if (!existsSync(document) || !document.endsWith('.md')) {
        broken.push(`${file}:${line} → ${target} (anchor on a non-document)`);
        continue;
      }
      if (!headings(document).has(anchor)) {
        broken.push(`${file}:${line} → ${target} (no such heading)`);
      }
    }

    expect(broken).toEqual([]);
  });
});

/** A package's `skills/` folder: it is installed whole and alone, so a link out of it leads nowhere. */
const SKILLS = /^packages\/[^/]+\/skills\//;

describe('a shipped skill links only to files that ship with it', () => {
  const pages = MARKDOWN.filter((file) => SKILLS.test(file));

  it('finds skills to check', () => {
    expect(pages).not.toEqual([]);
  });

  it.each(pages)('%s', (file) => {
    const root = SKILLS.exec(file)![0];
    const unshipped = linksIn(file)
      .filter(({ inside }) => inside !== undefined && !inside.startsWith(root))
      .map(({ target, line }) => `${file}:${line} → ${target}`);

    expect(unshipped).toEqual([]);
  });
});

/** The action's own directory: the root of `Variance-Authority/action`, which a release publishes. */
const ACTION = '.github/actions/variance';

/**
 * Where a public page does not lead: our history, and `.github/`, which holds
 * this repository's own build. The action's README may name its own files,
 * since it is the front page of the repository the action is installed from.
 */
function internalTo(file: string, inside: string): boolean {
  if (inside.startsWith('docs/context/') || inside.startsWith('docs/specs/')) return true;
  const withinAction = file.startsWith(`${ACTION}/`) && inside.startsWith(`${ACTION}/`);
  return !withinAction && (inside === '.github' || inside.startsWith('.github/'));
}


describe('public documentation stands without this repository’s internals', () => {
  // An installed skill is read by an adopter's agent, so it is held as a public page is.
  it.each([...PUBLIC_MARKDOWN, ...MARKDOWN.filter((file) => SKILLS.test(file))])('%s', (file) => {
    const text = prose(file);
    const internal: string[] = [];

    for (const { target, line, inside } of linksIn(file)) {
      if (inside !== undefined && internalTo(file, inside)) internal.push(`${file}:${line} → ${target}`);
    }

    for (const match of text.matchAll(INTO_GITHUB)) {
      internal.push(`${file}:${lineOf(text, match.index)} → ${match[0]}`);
    }

    for (const match of text.matchAll(/\b(?:ADR-\d{4}|(?:journal|spec)\s+\d{4})\b/gi)) {
      internal.push(`${file}:${lineOf(text, match.index)} → ${match[0]}`);
    }

    for (const match of text.matchAll(
      /\b(?:docs\/(?:context|specs)|context\/(?:adr|journal)|context\/checkpoint\.md|specs\/\d{4}-[\w-]+\.md)(?:\/[\w./-]+)?/gi,
    )) {
      internal.push(`${file}:${lineOf(text, match.index)} → ${match[0]}`);
    }

    expect(internal).toEqual([]);
  });
});

interface Claim {
  readonly path: string;
  /** Line of the opening backtick, 1-based, in the text the claim was read from. */
  readonly line: number;
}

/**
 * A path in backticks is a claim that the file is there.
 *
 * Only paths under this repository's own directories: `variance.config.json` and
 * `storybook-static/index.json` are things a *reader* has, and a checker that
 * demanded they exist here would be checking the wrong repository.
 *
 * The backticks are the discrimination, not decoration, and this is the one
 * place that spells it — both corpora below call this rather than each growing
 * a regex that drifts from the other. Matching bare repository-shaped tokens
 * instead finds `tools/call` and `tools/list`, which are JSON-RPC method names
 * in `packages/mcp`; a `packages/oxc` that is a sentence about a parser and
 * never was a directory; and half a dozen real paths with a full stop welded on
 * by the sentence they end. Inside backticks, every match is an address
 * somebody meant.
 */
function pathsIn(text: string): readonly Claim[] {
  const found: Claim[] = [];

  for (const match of text.matchAll(/`([\w./@-]+\.\w{1,5})(?::\d+)?`/g)) {
    const path = match[1]!;
    if (!REPO_DIRS.some((dir) => path.startsWith(dir))) continue;
    if (path in FOREIGN) continue;
    found.push({ path, line: lineOf(text, match.index) });
  }
  return found;
}

/** The claims that name nothing, as `file:line → path`. */
function unresolved(file: string, claimed: readonly Claim[]): string[] {
  return claimed
    .filter((claim) => !existsSync(join(ROOT, claim.path)))
    .map((claim) => `${file}:${claim.line} → ${claim.path}`);
}

describe('every path named in prose exists', () => {
  it.each(MARKDOWN)('%s', (file) => {
    expect(unresolved(file, pathsIn(prose(file)))).toEqual([]);
  });
});

describe('every path named in a comment exists', () => {
  const CLAIMED = new Map(SOURCE.map((file) => [file, pathsIn(commentsOf(file))] as const));

  it('finds paths to check, so this rule cannot pass by reading nothing', () => {
    // Both halves can go quiet without anything else noticing. A pathspec that
    // stops matching empties the corpus; a comment scanner that stops finding
    // comments empties every file in it. Either way the six hundred assertions
    // below all pass, having read nothing.
    expect(SOURCE.length).toBeGreaterThan(100);
    expect([...CLAIMED.values()].flat().length).toBeGreaterThan(50);
  });

  it.each(['.mts', '.cts', '.cjs'])('reads the comments of %s modules too', (extension) => {
    expect(SOURCE.some((file) => file.endsWith(extension))).toBe(true);
  });

  it.each(SOURCE)('%s', (file) => {
    expect(unresolved(file, CLAIMED.get(file) ?? [])).toEqual([]);
  });
});

/**
 * `Component src/file.tsx:42` is two claims, and the second is the one that rots.
 *
 * The file moves and the line number does not, so the reference keeps resolving
 * and starts landing on something else. Twelve of these were pointing at
 * unrelated source before anybody read one. Where the prose names what is there,
 * the line has to define it.
 */
describe('every file:line reference lands where it says', () => {
  const TRACKED = new Set(
    execFileSync('git', ['ls-files'], { cwd: ROOT, encoding: 'utf8' })
      .trim()
      .split('\n')
      .filter((file) => existsSync(join(ROOT, file))),
  );

  /**
   * The file a reference names: relative to the document, or from the
   * repository root. A path that is neither names no file, however many tracked
   * files end the same way — two paths are two files.
   */
  function locate(file: string, path: string): string | null {
    const beside = relative(ROOT, resolve(dirname(join(ROOT, file)), path));
    if (TRACKED.has(beside)) return beside;
    return TRACKED.has(path) ? path : null;
  }

  it('names no file for a path that only ends like one', () => {
    // `cases/storybook-case/src/ds.jsx` is tracked and is the only file ending in
    // `src/ds.jsx`. Neither beside a page in docs/ nor at the root is there one.
    expect([...TRACKED].filter((tracked) => tracked.endsWith('/src/ds.jsx'))).toEqual([
      'cases/storybook-case/src/ds.jsx',
    ]);
    expect(locate('docs/architecture.md', 'src/ds.jsx')).toBeNull();
  });

  it.each(MARKDOWN)('%s', (file) => {
    const text = readFileSync(join(ROOT, file), 'utf8');
    const wrong: string[] = [];

    for (const match of text.matchAll(
      /(?:(?<![\w$])([A-Z][A-Za-z0-9_]*)[ \t]+)?`?([\w./-]+\.(?:[cm]?tsx?|[cm]?jsx?))`?:(\d+)/g,
    )) {
      const [, named, path = '', digits = ''] = match;
      if (path in FOREIGN) continue;

      const where = `${file}:${lineOf(text, match.index)}`;
      const target = locate(file, path);
      if (target === null) {
        wrong.push(`${where} → ${path} (no such file)`);
        continue;
      }

      const lines = readFileSync(join(ROOT, target), 'utf8').split('\n');
      const line = Number(digits);
      if (line < 1 || line > lines.length) {
        wrong.push(`${where} → ${target}:${line} (the file has ${lines.length} lines)`);
        continue;
      }

      // Only when the prose names what is there. `at packages/core/src/region.ts:82`
      // claims a place and nothing about it; `Heading src/surface.tsx:153` claims
      // that line 153 is where `Heading` is.
      if (named !== undefined && !new RegExp(`\\b${named}\\b`).test(lines[line - 1]!)) {
        wrong.push(`${where} → ${target}:${line} does not mention ${named}: ${lines[line - 1]!.trim()}`);
      }
    }

    expect(wrong).toEqual([]);
  });
});
