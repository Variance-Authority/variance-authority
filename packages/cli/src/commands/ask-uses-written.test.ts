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

async function uses(name: string): Promise<string> {
  const { code, out, err } = await run(['ask', 'uses', '--name', name]);
  expect(err).toBe('');
  expect(code).toBe(EXIT_CLEAN);
  return out;
}

/** The lines on how callers write the name: from their heading to the order line of the places. */
async function written(name: string): Promise<string[]> {
  const lines = (await uses(name)).split('\n');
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
      '  1 spreads into it or computes a key, so more may be set there.',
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
      '  2nd argument 2: .replace 2 (true 2)',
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
  });
});
