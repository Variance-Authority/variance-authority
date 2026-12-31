import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EXIT_CLEAN } from '../exit.js';
import { checkout, run } from './ask-packages.fixture.js';

/**
 * `variance ask uses` over a component and a function: which props and
 * arguments the source files that import it write, read from their calls. A
 * file counts once however often it writes a prop.
 */

const cwd = process.cwd();

beforeEach(() => {
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-written-cache-')));
});

afterEach(() => {
  process.chdir(cwd);
  vi.unstubAllEnvs();
});

const LIBRARY = {
  'packages/lib/src/index.ts': "export { Header, leave, SIZE } from './header.js';\nexport type { Props } from './header.js';\n",
  'packages/lib/src/header.tsx':
    'export interface Props { title: string }\nexport const SIZE = 3;\nexport function Header(props: Props) {\n  return null;\n}\nexport function leave(to: string, options?: object): void {}\n',
};

async function uses(name: string, file?: string): Promise<string> {
  const { code, out, err } = await run(['ask', 'uses', '--name', name, ...(file === undefined ? [] : ['--file', file])]);
  expect(err).toBe('');
  expect(code).toBe(EXIT_CLEAN);
  return out;
}

/** The lines on how callers write the name: from their heading to the order line of the places. */
async function written(name: string, file?: string): Promise<string[]> {
  const lines = (await uses(name, file)).split('\n');
  const from = lines.findIndex((line) => line.startsWith('How the '));
  return from === -1 ? [] : lines.slice(from, lines.findIndex((line) => line.startsWith('Path order')));
}

describe('variance ask uses over what callers write', () => {
  it('counts the source files that write each prop, with the values and keys two of them share', async () => {
    checkout({
      ...LIBRARY,
      'apps/app/src/one.tsx':
        "import { Header } from '@acme/lib';\nexport const one = () => (\n  <Header\n    title=\"One\"\n    spacing=\"bleed\"\n    back={{ href: '/', label: 'Home' }}\n    sticky\n  />\n);\nexport const again = () => <Header title=\"Again\" />;\n",
      'apps/app/src/two.tsx':
        "import { Header as Top } from '@acme/lib';\nexport const two = () => <Top title=\"Two\" spacing={'bleed'} back={{ href: '/two' }} />;\n",
      'apps/app/src/three.tsx':
        "import * as lib from '@acme/lib';\nexport const three = (rest: object) => <lib.Header title=\"Three\" spacing=\"compact\" {...rest} />;\n",
    });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    expect(await written('Header')).toEqual([
      'How the 3 source files that import it and call or render it write it:',
      '  spacing 3: "bleed" 2',
      '  title 3',
      '  back 2: .href 2',
      '  sticky 1',
      '  1 spreads into it, so more may be set there.',
      '',
    ]);
  });

  it('counts the arguments of a function by position, and the keys of an object written there', async () => {
    checkout({
      ...LIBRARY,
      'apps/app/src/one.ts': "import { leave } from '@acme/lib';\nleave('/home', { replace: true, state: 1 });\n",
      'apps/app/src/two.ts': "import { leave } from '@acme/lib';\nleave('/home', { replace: true });\n",
      'apps/app/src/three.ts': "import { leave } from '@acme/lib';\nexport const go = (to: string) => leave(to);\n",
    });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    expect(await written('leave')).toEqual([
      'How the 3 source files that import it and call or render it write it:',
      '  1st argument 3: "/home" 2',
      '  2nd argument 2: .replace 2',
      '',
    ]);
  });

  it('counts no call of a namesake, of a test, or of a type-only import', async () => {
    checkout({
      ...LIBRARY,
      'apps/app/src/one.ts': "import { leave } from '@acme/lib';\nleave('/one');\nexport const own = (leave: (to: string, more: string) => void) => leave('/own', 'more');\n",
      'apps/app/src/one.test.ts': "import { leave } from '@acme/lib';\nleave('/one', { tested: true });\n",
      'apps/app/src/typed.ts': "import type { leave } from '@acme/lib';\nexport type Leave = typeof leave;\n",
    });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    expect(await written('leave')).toEqual(['How the 1 source file that imports it and calls or renders it writes it:', '  1st argument 1', '']);
  });

  it('says nothing of how a name no file calls is written', async () => {
    checkout({
      ...LIBRARY,
      'apps/app/src/size.ts': "import { SIZE, type Props } from '@acme/lib';\nexport const size = SIZE + 1;\nexport const text = SIZE.toFixed(2);\nexport type Mine = Props;\n",
    });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    expect(await uses('SIZE')).toContain('apps/app/src/size.ts:1');
    expect(await written('SIZE')).toEqual([]);
    expect(await written('Props')).toEqual([]);
  });

  it('counts the callers of a component its entry publishes under another name', async () => {
    checkout({
      'packages/lib/src/index.ts': "export { Header, Header as Banner } from './header.js';\n",
      'packages/lib/src/header.tsx': 'export function Header(props: { title: string }) {\n  return null;\n}\n',
      'apps/app/src/one.tsx': "import { Banner } from '@acme/lib';\nexport const one = () => <Banner title=\"T\" />;\n",
      'apps/app/src/two.tsx': "import { Banner as Top } from '@acme/lib';\nexport const two = () => <Top title=\"T\" />;\n",
      'apps/app/src/three.tsx': "import * as lib from '@acme/lib';\nexport const three = () => <lib.Banner title=\"T\" />;\n",
      'apps/app/src/four.tsx': "import { Header } from '@acme/lib';\nexport const four = () => <Header title=\"T\" />;\n",
    });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    expect(await written('Header')).toEqual(['How the 4 source files that import it and call or render it write it:', '  title 4: "T" 4', '']);
  });

  it('counts a call through a namespace, a loaded module, a computed name and a second alias', async () => {
    checkout({
      ...LIBRARY,
      'apps/app/src/computed.ts': "import * as lib from '@acme/lib';\nlib['leave']('/home');\n",
      'apps/app/src/loaded.ts': "export const go = async () => {\n  const { leave: out } = await import('@acme/lib');\n  out('/home');\n};\n",
      'apps/app/src/required.ts': "const { leave } = require('@acme/lib');\nleave('/home');\n",
      'apps/app/src/then.ts': "export const go = () => import('@acme/lib').then((lib) => lib.leave('/home'));\n",
      'apps/app/src/twice.ts': "import { leave, leave as out } from '@acme/lib';\nexport const kept = leave;\nout('/home');\n",
    });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    expect(await written('leave')).toEqual(['How the 5 source files that import it and call or render it write it:', '  1st argument 5: "/home" 5', '']);
  });

  it('counts no member another object holds by the same name on the same line', async () => {
    checkout({
      ...LIBRARY,
      'apps/app/src/nested.ts': "import * as lib from '@acme/lib';\nexport const go = (rows: any) => lib.leave(rows.leave('own', 'two', 'three'));\n",
      'apps/app/src/shadowed.ts': "import * as L from '@acme/lib';\nL.leave('/a'); { const L = { leave: (...all: string[]) => all }; L.leave('b', 'c'); }\n",
    });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    expect(await written('leave')).toEqual(['How the 2 source files that import it and call or render it write it:', '  1st argument 2', '']);
  });

  it('counts every way one line reaches the name, and no other module asked for on the same line', async () => {
    checkout({
      'packages/lib/src/index.ts': "export * as first from './greet.js';\nexport * as second from './greet.js';\nexport { greet } from './greet.js';\n",
      'packages/lib/src/greet.ts': 'export function greet(...all: unknown[]): void {}\n',
      'apps/app/src/other.ts': 'export function greet(...all: unknown[]): void {}\n',
      'apps/app/src/inside.ts': "import * as lib from '@acme/lib';\nlib.first.greet(1); lib.second.greet(1, 2);\n",
      'apps/app/src/twice.ts': "import * as a from '@acme/lib';\nimport * as b from '@acme/lib';\na.greet(1); b.greet(1, 2);\n",
      'apps/app/src/beside.ts': "import * as a from '@acme/lib'; import * as o from './other.js';\na.greet(1); o.greet(1, 2, 3);\n",
    });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    expect(await written('greet', 'packages/lib/src/greet.ts')).toEqual([
      'How the 4 source files that import it and call or render it write it:',
      '  1st argument 4: 1 3',
      '  2nd argument 2: 2 2',
      '',
    ]);
  });

  it('tells a name read off the module from the same name read off a namespace inside it', async () => {
    checkout({
      'packages/lib/src/index.ts': "export { leave } from './new.js';\nexport * as old from './old.js';\n",
      'packages/lib/src/new.ts': 'export function leave(to: string): void {}\n',
      'packages/lib/src/old.ts': 'export function leave(to: string, options?: string): void {}\n',
      'apps/app/src/both.ts': "import * as lib from '@acme/lib';\nlib.leave('new'); lib.old.leave('old', 'second');\n",
    });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    expect(await written('leave', 'packages/lib/src/old.ts')).toEqual([
      'How the 1 source file that imports it and calls or renders it writes it:',
      '  1st argument 1',
      '  2nd argument 1',
      '',
    ]);
    expect(await written('leave', 'packages/lib/src/new.ts')).toEqual(['How the 1 source file that imports it and calls or renders it writes it:', '  1st argument 1', '']);
  });

  it('counts the calls under each name one import gives a declaration exported twice', async () => {
    checkout({
      'packages/lib/src/index.ts': "export { Header, Header as default } from './header.js';\n",
      'packages/lib/src/header.tsx': 'export function Header(props: { title?: string; sticky?: boolean }) {\n  return null;\n}\n',
      'apps/app/src/both.tsx': "import Header, { Header as Top } from '@acme/lib';\nexport const both = [<Header title=\"T\" />, <Top sticky />];\n",
    });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    expect(await written('Header')).toEqual(['How the 1 source file that imports it and calls or renders it writes it:', '  sticky 1', '  title 1', '']);
  });

  it('counts the values it leaves out of a long list', async () => {
    const values = Array.from({ length: 14 }, (_, at) => `leave('/${String(at).padStart(2, '0')}');\n`).join('');
    checkout({
      ...LIBRARY,
      'apps/app/src/one.ts': `import { leave } from '@acme/lib';\n${values}`,
      'apps/app/src/two.ts': `import { leave } from '@acme/lib';\n${values}`,
    });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    expect((await written('leave'))[1]).toMatch(/^ {2}1st argument 2: "\/00" 2, .*"\/11" 2, \+2 more$/u);
  });

  it('says which source files it could not read as indexed, rather than count without them', async () => {
    const root = checkout({
      ...LIBRARY,
      'apps/app/src/one.ts': "import { leave } from '@acme/lib';\nleave('/one');\n",
      'apps/app/src/two.ts': "import { leave } from '@acme/lib';\nleave('/two');\n",
    });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);
    writeFileSync(join(root, 'apps/app/src/two.ts'), "import { leave } from '@acme/lib';\nleave('/two', {});\n");

    expect(await written('leave')).toEqual([
      'How the 1 source file that imports it and calls or renders it writes it:',
      '  1st argument 1',
      '  1 more changed since the index or did not parse, and is not counted here.',
      '',
    ]);

    writeFileSync(join(root, 'apps/app/src/one.ts'), "import { leave } from '@acme/lib';\nleave('/one', {});\n");
    expect(await written('leave')).toEqual(['How the 2 source files that import it write it is not known: they changed since the index or did not parse.', '']);
  });
});
