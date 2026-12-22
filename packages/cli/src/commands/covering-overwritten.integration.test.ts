import { execFile } from 'node:child_process';
import { access, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { replaying } from '../../../../tools/tla-plan-replaying.js';
import coverageReports from './__fixtures__/coverage-report.cases.json' with { type: 'json' };
import { updateSourceIndex } from '@variance-authority/sense/published';
import { repositoryLayers, testCoverageFile } from '@variance-authority/sense/record-location';
import { readFlags } from '../args.js';
import { parseCoveringArgs } from '../covering-args.js';
import '../bin.fixture.js';
import { main } from '../bin.js';
import { flagsFor, synopsisFor } from '../usage.js';
import type { Covering } from './covering.js';
import { formatCovering } from './covering-text.js';
import { coveringAnswer } from './covering-suites.js';
import { committedCheckout, repository } from './committed-checkout.fixture.js';
import { git } from './review-fixture.js';

// A full run, then an edit inside `beta`, a run of the one case that does not
// enter it, and a checkout back to the committed text. The run in part lays
// the record in the edited text, where the edit reached `beta`'s region, so
// the case that ran it at the commit, `beta adds`, did not land there. Which
// case runs `beta` now is not known: no line of it is measured absence.

const SOURCE = `export function alpha(value: number): number {
  return value * 2;
}

// beta adds one
export function beta(value: number): number {
  const more = value + 1;
  const again = more;
  return more;
}
`;

const TEST = `import { describe, expect, it } from 'vitest';
import { alpha, beta } from './a.js';

describe('a', () => {
  it('alpha doubles', () => expect(alpha(2)).toBe(4));
  it('beta adds', () => expect(beta(1)).toBe(2));
});
`;

const CONFIG = `import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { withTestSelection } from '@variance-authority/sense/vitest';
import { defineConfig } from 'vitest/config';

const root = fileURLToPath(new URL('.', import.meta.url));
const source = resolve(root, 'src');

export default withTestSelection(
  defineConfig({ root, test: { include: ['src/*.test.ts'], environment: 'node' } }),
  { coverageFile: process.env['VARIANCE_AUTHORITY_COVERAGE']!, include: (file) => file.startsWith(source) && !file.endsWith('.test.ts') },
);
`;

const UNKNOWN = 'is in a text a case ran over, but a run over another text has landed there since, so which case ran it is not known.';

const ask = async (root: string, ...argv: string[]): Promise<{ readonly answer: Covering; readonly text: string }> => {
  const answer = await coveringAnswer(parseCoveringArgs(readFlags(['--root', root, ...argv], 'covering', flagsFor('covering'), synopsisFor('covering')))) as Covering;
  return { answer, text: formatCovering(answer, 'text', Date.now()) };
};

const vitest = (root: string, ...argv: string[]) => promisify(execFile)(
  process.execPath,
  [resolve(repository, 'node_modules/vitest/vitest.mjs'), 'run', '--config', resolve(root, 'vitest.config.ts'), ...argv],
  { cwd: root, env: { ...process.env, VARIANCE_AUTHORITY_COVERAGE: testCoverageFile(root) } },
);

/** A committed checkout of `files` beside the repository's modules, with a vitest config that records the source. */
const checkout = (files: Readonly<Record<string, string>>): Promise<string> =>
  committedCheckout('variance-covering-overwritten-', {
    'package.json': '{ "name": "overwritten-fixture", "private": true, "type": "module" }\n',
    'vitest.config.ts': CONFIG,
    ...files,
  });

it('accounts for the same older module load when asked by file and by line', async () => {
  const before = `export function before(): number {
  return 3;
}
`;
  const imports = `import { expect, test } from 'vitest';
import { variancePrecondition } from '@variance-authority/sense/precondition';
import { before } from './a.js';
`;
  const root = await checkout({
    'src/a.ts': `${before}
export function fresh(): number {
  return 4;
}
`,
    'src/a.test.ts': `${imports}test('calls before', () => {
  variancePrecondition('flags', { active: true });
  expect(before()).toBe(3);
});
`,
    'src/b.test.ts': `${imports}test('loads before', () => {
  variancePrecondition('flags', { active: false });
  expect(typeof before).toBe('function');
});
`,
  });
  try {
    await vitest(root);
    await writeFile(join(root, 'src/a.ts'), before);
    await vitest(root, 'src/a.test.ts');
    git(root, ['checkout', '--quiet', 'src/a.ts']);
    await updateSourceIndex(root);

    const span = [{ startLine: 4, endLine: 7 }];
    for (const target of [[], ['--line', '4-7'], ['--line', '3-7']]) {
      for (const filter of [[], ['--where', 'flags:active=true']]) {
        const { answer } = await ask(root, '--file', 'src/a.ts', ...target, ...filter);
        expect(answer.overwritten, [...target, ...filter].join(' ') || 'whole file').toEqual(span);
        expect(answer.written).toBeUndefined();
        expect(answer.gap).toMatchObject({ reason: 'stale', remedy: 'record' });
      }
      const { answer } = await ask(root, '--file', 'src/a.ts', ...target, '--cases', 'src/a.test.ts');
      expect(answer.written, `caller-only scope ${target.join(' ')}`).toEqual(span);
      expect(answer.overwritten).toBeUndefined();
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 120_000);

describe('a region a run in part cut to another text, with a case that ran it at the commit', () => {
  const cwd = process.cwd();
  const previous = process.env['VARIANCE_AUTHORITY_CACHE'];
  let root: string;
  let cache: string;

  beforeAll(async () => {
    cache = await mkdtemp(join(tmpdir(), 'variance-covering-overwritten-cache-'));
    process.env['VARIANCE_AUTHORITY_CACHE'] = cache;
    root = await checkout({ 'src/a.ts': SOURCE, 'src/a.test.ts': TEST });
    await vitest(root);
    await writeFile(join(root, 'src/a.ts'), SOURCE.replace('  return more;', '  return more + 1;'));
    await vitest(root, 'src/a.test.ts', '-t', 'alpha doubles');
    git(root, ['checkout', '--quiet', 'src/a.ts']);
    await updateSourceIndex(root);
    process.chdir(root);
  }, 120_000);

  afterAll(async () => {
    process.chdir(cwd);
    if (previous === undefined) delete process.env['VARIANCE_AUTHORITY_CACHE'];
    else process.env['VARIANCE_AUTHORITY_CACHE'] = previous;
    await Promise.all([root, cache].map((path) => rm(path, { recursive: true, force: true })));
  });

  it('says a line of the region the edit did not write as it says the line the edit wrote', async () => {
    const eight = await ask(root, '--file', 'src/a.ts', '--line', '8');
    expect(eight.text).toContain(`Line 8 of src/a.ts ${UNKNOWN}`);
    expect(eight.text).not.toMatch(/No named test covered|unwalked/);
    expect(eight.answer.overwritten).toEqual([{ startLine: 8, endLine: 8 }]);
    const nine = await ask(root, '--file', 'src/a.ts', '--line', '9');
    expect(nine.text).toContain(`Line 9 of src/a.ts ${UNKNOWN}`);
    expect(nine.answer.overwritten).toEqual([{ startLine: 9, endLine: 9 }]);
  });

  it('says every line of the region so at --lines and --function', async () => {
    const lines = await ask(root, '--file', 'src/a.ts', '--line', '6-10');
    expect(lines.text).not.toMatch(/No named test covered|unwalked/);
    expect(lines.answer.overwritten).toEqual([{ startLine: 7, endLine: 9 }]);
    const beta = await ask(root, '--file', 'src/a.ts', '--function', 'beta');
    expect(beta.text).not.toMatch(/No named test covered|no case covered|unwalked/);
    expect(beta.text).toContain('which case ran');
  });

  it('never calls the region unwalked in the whole file, nor under --since', async () => {
    const file = await ask(root, '--file', 'src/a.ts');
    expect(file.text).not.toContain('unwalked');
    expect(file.answer.overwritten).toEqual([{ startLine: 9, endLine: 9 }]);
    expect(file.answer.written).toBeUndefined();
    expect(file.answer.gap).toMatchObject({ reason: 'stale', remedy: 'record', scope: 'src/a.ts' });
    await writeFile(join(root, 'src/a.ts'), (await readFile(join(root, 'src/a.ts'), 'utf8')).replace('const again = more;', 'const again = more * 1;'));
    try {
      const since = await ask(root, '--since', 'HEAD');
      expect(since.text).not.toMatch(/no case covered|unwalked/);
      expect(since.text).toContain('which case ran');
    } finally {
      git(root, ['checkout', '--quiet', 'src/a.ts']);
    }
  });
});

// The same cut, then a run of another test file over the committed text, which
// numbers the record in it again. The cases that ran `beta` there still did
// not land on its region, so which one ran a line of it is still not known,
// and the answer does not say the record is numbered in another text.
const NUMBERED = `export function alpha(value: number): number {
  return value * 2;
}

export function beta(value: number): number {
  const more = value + 1;
  return more;
}

export function gamma(value: number): number {
  if (value > 0) {
    return value - 1;
  }
  return 0;
}
`;

const BOTH = `import { describe, expect, it } from 'vitest';
import { alpha, beta, gamma } from './a.js';

describe('a', () => {
  it('alpha doubles', () => expect(alpha(2)).toBe(4));
  it('beta adds', () => expect(beta(1)).toBe(2));
  it('gamma subtracts', () => expect(gamma(2)).toBe(1));
});
`;

const ZERO = `import { describe, expect, it } from 'vitest';
import { gamma } from './a.js';

describe('b', () => {
  it('gamma zero', () => expect(gamma(0)).toBe(0));
});
`;

describe('a region a run in part cut to another text, after a later run numbers the record in the asked one', () => {
  const cwd = process.cwd();
  const previous = process.env['VARIANCE_AUTHORITY_CACHE'];
  let root: string;
  let cache: string;

  beforeAll(async () => {
    cache = await mkdtemp(join(tmpdir(), 'variance-covering-overwritten-cache-'));
    process.env['VARIANCE_AUTHORITY_CACHE'] = cache;
    root = await checkout({ 'src/a.ts': NUMBERED, 'src/a.test.ts': BOTH, 'src/b.test.ts': ZERO });
    await vitest(root);
    await writeFile(join(root, 'src/a.ts'), `// header one\n// header two\n${NUMBERED.replace('const more = value + 1;', 'const more = value + 1 + 0;')}`);
    await vitest(root, 'src/a.test.ts', '-t', 'alpha doubles');
    git(root, ['checkout', '--quiet', 'src/a.ts']);
    await vitest(root, 'src/b.test.ts');
    await updateSourceIndex(root);
    process.chdir(root);
  }, 120_000);

  afterAll(async () => {
    process.chdir(cwd);
    if (previous === undefined) delete process.env['VARIANCE_AUTHORITY_CACHE'];
    else process.env['VARIANCE_AUTHORITY_CACHE'] = previous;
    await Promise.all([root, cache].map((path) => rm(path, { recursive: true, force: true })));
  });

  it('says a line of the region is not known to have run without saying the record is numbered in another text', async () => {
    const six = await ask(root, '--file', 'src/a.ts', '--line', '6');
    expect(six.answer.frame).toBe('recorded');
    expect(six.answer.overwritten).toEqual([{ startLine: 6, endLine: 6 }]);
    expect(six.text).toContain(`Line 6 of src/a.ts ${UNKNOWN}`);
    expect(six.text).not.toContain('numbered in another');
  });

  it('says so of the region under --function, --lines and the whole file', async () => {
    for (const argv of [['--function', 'beta'], ['--line', '5-8'], []]) {
      const { text } = await ask(root, '--file', 'src/a.ts', ...argv);
      expect(text).toMatch(/so which (other )?case ran/);
      expect(text).not.toContain('numbered in another');
    }
  });
});

// A full run over an uncommitted edit inside `alpha`, its kept text removed as a
// cleared cache leaves it, and a run of the one case that does not enter `beta`
// over the committed text. The landing cannot find the text `beta adds` ran
// over, so where its regions stand is not known: no line of the module is
// measured absence for it.
describe('a module a run in part laid over a text the landing cannot find', () => {
  const cwd = process.cwd();
  const previous = process.env['VARIANCE_AUTHORITY_CACHE'];
  let root: string;
  let cache: string;

  beforeAll(async () => {
    cache = await mkdtemp(join(tmpdir(), 'variance-covering-overwritten-cache-'));
    process.env['VARIANCE_AUTHORITY_CACHE'] = cache;
    root = await checkout({ 'src/a.ts': SOURCE, 'src/a.test.ts': TEST });
    await writeFile(join(root, 'src/a.ts'), SOURCE.replace('  return value * 2;', '  return value * 2 + 0;'));
    await vitest(root);
    const kept = join(repositoryLayers(root).top, '.texts');
    await access(kept);
    await rm(kept, { recursive: true });
    git(root, ['checkout', '--quiet', 'src/a.ts']);
    await vitest(root, 'src/a.test.ts', '-t', 'alpha doubles');
    await updateSourceIndex(root);
    process.chdir(root);
  }, 120_000);

  afterAll(async () => {
    process.chdir(cwd);
    if (previous === undefined) delete process.env['VARIANCE_AUTHORITY_CACHE'];
    else process.env['VARIANCE_AUTHORITY_CACHE'] = previous;
    await Promise.all([root, cache].map((path) => rm(path, { recursive: true, force: true })));
  });

  it('says a line only the case it could not place ran is not known to have run, never that no named test covered it', async () => {
    const seven = await ask(root, '--file', 'src/a.ts', '--line', '7');
    expect(seven.text).toContain(`Line 7 of src/a.ts ${UNKNOWN}`);
    expect(seven.text).not.toMatch(/No named test covered|unwalked/);
    expect(seven.answer.overwritten).toEqual([{ startLine: 7, endLine: 7 }]);
  });

  it('says so of the function it ran and of the whole file', async () => {
    for (const argv of [['--function', 'beta'], []]) {
      const { text } = await ask(root, '--file', 'src/a.ts', ...argv);
      expect(text).toContain('which case ran');
      expect(text).not.toMatch(/No named test covered|no case covered|unwalked/);
    }
  });
});

// A full run, an edit inside the branch of `gamma`, and a run of the one case
// that calls `gamma` without taking it, over the edited text. The case that
// took the branch ran it in the committed text, so which case runs the branch
// now is not known, though a case called into `gamma` over this text.
const BRANCHED = `export function gamma(value: number): number {
  if (value > 0) {
    return value - 1;
  }
  return 0;
}

export function negative(value: number): number {
  return value < 0 ? 1 : 0;
}
`;

const GAMMA = `import { describe, expect, it } from 'vitest';
import { gamma } from './a.js';

describe('a', () => {
  it('gamma subtracts', () => expect(gamma(2)).toBe(1));
  it('gamma zero', () => expect(gamma(0)).toBe(0));
});
`;

/** @spec TLA+ ../../../../tools/tla-test-plans/evidence/CoverageReport.tla */
describe('a branch a run in part cut to another text, inside a function a case called into there', () => {
  const cwd = process.cwd();
  const previous = process.env['VARIANCE_AUTHORITY_CACHE'];
  let root: string;
  let cache: string;

  const cli = async (...argv: string[]): Promise<string> => {
    let out = '';
    const code = await main([...argv, '--root', root], { out: (text) => (out += text), err: () => {} });
    expect(code).toBe(0);
    return out;
  };
  const review = (format: string) => cli('review', '--since', 'HEAD', '--format', format);

  beforeAll(async () => {
    cache = await mkdtemp(join(tmpdir(), 'variance-covering-overwritten-cache-'));
    process.env['VARIANCE_AUTHORITY_CACHE'] = cache;
    root = await checkout({ 'src/a.ts': BRANCHED, 'src/a.test.ts': GAMMA });
    await vitest(root);
    await writeFile(join(root, 'src/a.ts'), BRANCHED.replace('return value - 1;', 'return value - 1 + 0;'));
    await vitest(root, 'src/a.test.ts', '-t', 'gamma zero');
    await updateSourceIndex(root);
    process.chdir(root);
  }, 120_000);

  afterAll(async () => {
    process.chdir(cwd);
    if (previous === undefined) delete process.env['VARIANCE_AUTHORITY_CACHE'];
    else process.env['VARIANCE_AUTHORITY_CACHE'] = previous;
    await Promise.all([root, cache].map((path) => rm(path, { recursive: true, force: true })));
  });

  it.each(coverageReports)('reports current reach, measured absence and a historical visit in one answer', async (exported) => {
    const plan = replaying(exported);
    const covering = (format: 'json' | 'text') => cli('covering', '--file', 'src/a.ts', '--format', format);
    const answer = JSON.parse(await covering('json')) as Covering;
    const regions = plan.regions.map(({ line }) => {
      const row = answer.ranges?.find(({ startLine, endLine }) => startLine <= line && line <= endLine);
      if (row === undefined) throw new Error('No coverage range accounts for line ' + line);
      return {
        line,
        current: row.state ?? 'unknown',
        cases: row.tests.map(({ name }) => name).sort(),
        historical: (row.overwritten ?? []).map(({ name }) => name).sort(),
      };
    });

    expect(regions).toStrictEqual(plan.regions);
    const text = await covering('text');
    expect(text).toMatch(/line 3\n\s+this range .* which case ran it is not known/u);
    expect(text).toContain('No case called into line 9: unwalked.');
    expect(text).toContain('over another text of src/a.ts');
  });

  it('names the line of the branch no case called into as not known under --function, not as a part no case ran', async () => {
    const { answer, text } = await ask(root, '--file', 'src/a.ts', '--function', 'gamma');
    expect(answer.unrun).toBeUndefined();
    expect(answer.overwritten).toEqual([{ startLine: 3, endLine: 3 }]);
    expect(text).toContain(`Line 3 ${UNKNOWN}`);
  });

  it('counts the branch in the review comment, the handover and the text as code no case is known to have run', async () => {
    const markdown = await review('markdown');
    expect(markdown).toContain('**1 of 1 changed function has code no case is known to have run:** `gamma`.');
    expect(markdown).toContain('<summary>❔ Where no case is known to have run: 1 place in 1 function</summary>');
    expect(markdown).toContain('| `src/a.ts` | function bodies only | 🟢 1 near · ❔ 1 overwritten |');
    expect(markdown).not.toContain('Where no case ran');
    expect(await review('handover')).toContain('- ❔ `gamma` in `src/a.ts` — a part no case is known to have run; the rest 1 case, near: `src/a.test.ts`');
    const plain = await review('text');
    expect(plain).toContain('- 0 no case covered.\n- 1 no case is known to have covered: 1 modified.');
    expect(plain).toContain('src/a.ts:2-4 branch gamma — no case is known to have covered it: a case ran it in a text an edit wrote over (modified)');
  });
});
