import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sourceIndexPath } from '@variance-authority/sense/source-index';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EXIT_CLEAN, EXIT_OPERATOR } from '../exit.js';
import { checkout, run } from './ask-packages.fixture.js';
import { ACCOUNTS, JAVA_MEMBERS } from './java-members.fixture.js';

/**
 * `variance ask uses` over a member of an interface, a type literal or a
 * class, and `variance ask grep --to`. A member is never imported, so `uses`
 * names its declarations, which the scan records, and says that a use whose
 * type the line does not write is TypeScript's to find, at the declaration it
 * names. The text search over the files that import a declaring file finds
 * the name as text. An object literal's key declares nothing, and a file that
 * does not import the declaration is not searched.
 */

const cwd = process.cwd();

beforeEach(() => {
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-members-cache-')));
});

afterEach(() => {
  process.chdir(cwd);
  vi.unstubAllEnvs();
});

const SCANNER = {
  'packages/lib/src/native.ts':
    'export interface Scanner {\n  resolveThings?(root: string): string[];\n}\n\nexport function scanner(): Scanner {\n  return {};\n}\n',
  'packages/lib/src/effects.ts':
    "import { scanner } from './native.js';\nconst held = scanner();\nexport const things = held.resolveThings!('.');\nexport const has = typeof held.resolveThings === 'function';\n",
  'packages/lib/src/references.ts':
    "import { things } from './effects.js';\nimport { scanner } from './native.js';\nconst { resolveThings } = scanner();\nexport const all = [things, resolveThings];\n",
  'packages/lib/src/references.test.ts':
    "import { scanner } from './native.js';\nexport const probe = scanner()['resolveThings'];\n",
  'packages/lib/src/accessor.ts':
    "import type { Scanner } from './native.js';\nconst entry = <K extends keyof Scanner>(key: K) => key;\nexport const resolve = entry('resolveThings');\n",
  'packages/kit/src/elsewhere.ts': 'export const other = { resolveThings: () => [] };\nexport const read = other.resolveThings();\n',
};

const STOP =
  "A use is listed here only where the value's type is written, on its line or on the value's declaration. A use through an inferred value, a generic, a subtype by `extends`, " +
  "a JSX attribute, a utility type or an inline type literal is not: which type a value has is a type checker's answer, and none runs here.";
const ROUTE = "Ask TypeScript for those: its language service's find-references on `Scanner.resolveThings` at packages/lib/src/native.ts:2.";

describe('variance ask uses over a member', () => {
  it('names the declaration of an interface member and hands the uses no line types to TypeScript at that declaration', async () => {
    checkout(SCANNER);
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const { code, out } = await run(['ask', 'uses', '--name', 'resolveThings']);
    expect(code).toBe(EXIT_CLEAN);
    // `references.ts` binds the name at its top level, by destructuring, which
    // declares nothing and is answered after the member.
    expect(out).toMatch(/^`resolveThings` is no exported name; it is a member, declared in 1 place:/);
    expect(out).toContain('`resolveThings` [binding] is bound, not declared, at packages/lib/src/references.ts:3, so nothing outside that file can import it.');
    expect(out).toMatch(/^packages\/lib\/src\/native\.ts:2 — Scanner$/m);
    expect(out).toContain(`${STOP}\n${ROUTE}`);
    expect(out).not.toContain('docs_grep');
    expect(out).not.toContain('elsewhere.ts');
  });

  it('names the member under the headline of a declaration its file keeps, before any use', async () => {
    checkout({ ...SCANNER, 'packages/kit/src/own.ts': 'function resolveThings() {\n  return [];\n}\nexport const kept = resolveThings();\n' });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const [headline, ...rest] = (await run(['ask', 'uses', '--name', 'resolveThings'])).out.split('\n');
    expect(headline).toMatch(/^`resolveThings` \[function\] is declared, not exported, at packages\/kit\/src\/own\.ts:1/);
    expect(rest.slice(0, 2)).toEqual(['It is declared once more, as another thing, answered below:', '  packages/lib/src/native.ts:2, a member of `Scanner`']);
  });

  it('says nothing of types for a name that is no member', async () => {
    checkout(SCANNER);
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const { code, out } = await run(['ask', 'uses', '--name', 'scanner']);
    expect(code).toBe(EXIT_CLEAN);
    expect(out).toMatch(/^packages\/lib\/src\/effects\.ts:1; used on line 2$/m);
    expect(out).not.toContain('type checker');
    expect(out).not.toContain('find-references');
  });

  it('finds the callers of a member in the files that import its declaration', async () => {
    checkout(SCANNER);
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const { code, out } = await run(['ask', 'grep', '--query', '\\bresolveThings\\b', '--to', 'packages/lib/src/native.ts']);
    expect(code).toBe(EXIT_CLEAN);
    expect(out).toMatch(/^packages\/lib\/src\/effects\.ts\n  3: /m);
    expect(out).toMatch(/^packages\/lib\/src\/references\.ts\n  3: /m);
    expect(out).toMatch(/^packages\/lib\/src\/references\.test\.ts:2:/m);
    expect(out).toMatch(/^packages\/lib\/src\/accessor\.ts:3:/m);
    expect(out).not.toContain('elsewhere.ts');
  });

  it('lists every file that declares a member, as the newest index reads each one', async () => {
    checkout({
      ...SCANNER,
      'packages/kit/src/held.ts': 'export class Held {\n  constructor(private resolveThings: () => string[]) {}\n}\n',
      'packages/lib/src/legacy.ts': 'export type Legacy = {\n  resolveThings(): string[];\n};\n',
    });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    // The second index layers over the first: `native.ts` is rewritten, its
    // declaration three lines lower and a second container beside it,
    // `legacy.ts` drops its declaration, and `held.ts` is read as it was.
    const root = process.cwd();
    writeFileSync(
      join(root, 'packages/lib/src/native.ts'),
      '// Moved.\n\n\nexport interface Scanner {\n  resolveThings?(root: string): string[];\n}\n\nexport interface Later {\n  resolveThings(): void;\n}\n\nexport function scanner(): Scanner {\n  return {};\n}\n',
    );
    writeFileSync(join(root, 'packages/lib/src/legacy.ts'), 'export type Legacy = {\n  other(): string[];\n};\n');
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const { code, out } = await run(['ask', 'uses', '--name', 'resolveThings']);
    expect(code).toBe(EXIT_CLEAN);
    expect(out).toMatch(/^`resolveThings` is no exported name; it is a member, declared in 3 places:/);
    const listed = out.split('\n').filter((line) => (/ — /.test(line) || /^\S+:\d+$/.test(line)) && /\.ts:\d+/.test(line));
    // `references.ts` destructures its own `resolveThings` and reads it a line
    // later, which is a use in the file that binds it, listed under its own
    // heading after the members.
    expect(out).toContain('\nUsed in packages/lib/src/references.ts — @acme/lib, which binds it:\n\n  4\n');
    expect(out.indexOf('Used in packages/lib/src/references.ts')).toBeGreaterThan(out.indexOf('packages/kit/src/held.ts:2 — Held'));
    expect(listed).toEqual([
      'packages/kit/src/held.ts:2 — Held',
      'packages/lib/src/native.ts:5 — Scanner',
      'packages/lib/src/native.ts:9 — Later',
    ]);

    // Crossed with another question, the file declaring it twice is one file
    // at both lines.
    const crossed = await run(['ask', 'intersection', 'uses --name resolveThings', 'discover --path native']);
    expect(crossed.code).toBe(EXIT_CLEAN);
    expect(crossed.out).toContain('packages/lib/src/native.ts — 1: lines 5, 9 · 2: the file');
  });

  it('answers a name that is exported and a member with its imports, then its declarations', async () => {
    checkout({
      ...SCANNER,
      'packages/lib/src/wrap.ts': 'export function resolveThings(): string[] {\n  return [];\n}\n',
      'packages/lib/src/wrapped.ts': "import { resolveThings } from './wrap.js';\nexport const wrapped = resolveThings();\n",
    });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const { code, out } = await run(['ask', 'uses', '--name', 'resolveThings']);
    expect(code).toBe(EXIT_CLEAN);
    const imported = out.search(/^packages\/lib\/src\/wrapped\.ts:1; used on line 2$/m);
    const member = out.indexOf('`resolveThings` is a member too, declared in 1 place:');
    expect(imported).toBeGreaterThanOrEqual(0);
    expect(member).toBeGreaterThan(imported);
    expect(out.slice(member)).toMatch(/^packages\/lib\/src\/native\.ts:2 — Scanner$/m);
    expect(out.slice(member)).toContain(ROUTE);
  });

  it('says where its reading of members stops for a name nothing declares, naming the languages whose members were not read', async () => {
    checkout({ ...SCANNER, 'tools/scan.py': 'class Scanner:\n    def scan_things(self):\n        return []\n' });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const { code, out, err } = await run(['ask', 'uses', '--name', 'scan_things']);
    expect(code).toBe(EXIT_CLEAN);
    expect(err).toBe('');
    expect(out).toContain('`scan_things` is not published by this workspace');
    expect(out).toContain('No file in this workspace declares `scan_things` at its top level, and no member read from JavaScript and TypeScript files and Java top-level and member types has that name.');
    expect(out).toContain(
      "Members are read from JavaScript and TypeScript files and Java top-level and member types only, and this workspace's Python files were not read for them: " +
        "if `scan_things` is a member there, ask their language server's workspace symbols for it, then its find-references on the declaration.",
    );
  });

  it('says, under the members it lists, that the languages whose members were not read may declare it too', async () => {
    checkout({ ...SCANNER, 'tools/scan.py': 'class Scanner:\n    def resolveThings(self):\n        return []\n' });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const { code, out } = await run(['ask', 'uses', '--name', 'resolveThings']);
    expect(code).toBe(EXIT_CLEAN);
    expect(out).toContain(
      `${STOP}\n${ROUTE}\nMembers are read from JavaScript and TypeScript files and Java top-level and member types only, and this workspace's Python files were not read for them: ` +
        "if `resolveThings` is a member there too, ask their language server's workspace symbols for it, then its find-references on the declaration.",
    );
  });

  it('says nothing of other languages for a name nothing declares in a workspace of JavaScript and TypeScript', async () => {
    checkout(SCANNER);
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const { code, out, err } = await run(['ask', 'uses', '--name', 'scan_things']);
    expect(code).toBe(EXIT_CLEAN);
    expect(err).toBe('');
    expect(out).toContain('`scan_things` is not published by this workspace');
    expect(out).not.toContain('Members are read');
  });

  it('lists the line of a Java file that calls a Java member through a parameter written as its type', async () => {
    const teller = 'lib/src/main/java/p/Teller.java';
    checkout({ ...JAVA_MEMBERS, [teller]: 'package p;\npublic class Teller {\n    void run(Accounts accounts) { accounts.closeAndSettle("a"); }\n}\n' });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const { code, out } = await run(['ask', 'uses', '--name', 'Accounts.closeAndSettle']);
    expect(code).toBe(EXIT_CLEAN);
    expect(out).toContain(`\`Accounts.closeAndSettle\`, declared at ${ACCOUNTS}:7, is used in 1 place:`);
    expect(out).toMatch(/^lib\/src\/main\/java\/p\/Teller\.java:3 — (\S+, )?read$/m);
    expect(out).not.toContain('read from JavaScript and TypeScript files only');
    expect(out).not.toContain("TypeScript's language service");
    expect(out).toContain("Ask the declaration's own language for those: its language server's find-references");
  });

  it("sends a member declared in Java and in TypeScript to each declaration's own type checker", async () => {
    checkout({ ...JAVA_MEMBERS, 'web/src/accounts.ts': 'export class Accounts {\n  closeAndSettle(id: string) {}\n}\n' });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const { code, out } = await run(['ask', 'uses', '--name', 'Accounts.closeAndSettle']);
    expect(code).toBe(EXIT_CLEAN);
    expect(out).toContain("each declaration's own language server's go-to-implementation");
    expect(out).toContain("Ask the declaration's own language's type checker for those: its find-references");
  });

  it('names the Kotlin importer of a Java member as unread, and never says no line uses it', async () => {
    const teller = 'lib/src/main/kotlin/q/Teller.kt';
    checkout({ ...JAVA_MEMBERS, [teller]: 'package q\n\nimport p.Accounts\n\nfun run(accounts: Accounts) = accounts.closeAndSettle("a")\n' });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const { code, out } = await run(['ask', 'uses', '--name', 'Accounts.closeAndSettle']);
    expect(code).toBe(EXIT_CLEAN);
    expect(out).toContain(`Lines that use a member are read from JavaScript, TypeScript and Java files only, so none is listed for \`Accounts\` at ${ACCOUNTS}:7 from ${teller}.`);
    expect(out).not.toContain('No line uses');
  });

  it('lists, in a consumer, the line that calls a member through a value written as the imported type', async () => {
    const consumer = 'packages/lib/src/walk.ts';
    checkout({
      ...SCANNER,
      [consumer]: "import type { Scanner } from './native.js';\n\nexport function walk(held: Scanner) {\n  return held.resolveThings?.('.');\n}\n",
    });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const { code, out } = await run(['ask', 'uses', '--name', 'Scanner', '--consumer', consumer]);
    expect(code).toBe(EXIT_CLEAN);
    expect(out).toContain("  3: export function walk(held: Scanner) {\n  4: return held.resolveThings?.('.');\n");
  });

  it('lists the line that calls a member through a value written as the name a barrel re-exports its type as', async () => {
    const consumer = 'packages/lib/src/walk.ts';
    checkout({
      ...SCANNER,
      'packages/lib/src/barrel.ts': "export type { Scanner as Reader } from './native.js';\n",
      [consumer]: "import type { Reader } from './barrel.js';\n\nexport function walk(held: Reader) {\n  return held.resolveThings?.('.');\n}\n",
    });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const { code, out } = await run(['ask', 'uses', '--name', 'resolveThings']);
    expect(code).toBe(EXIT_CLEAN);
    expect(out).toMatch(new RegExp(`^${consumer.replaceAll('.', '\\.')}:4\\b`, 'm'));
  });

  it('lists, in a consumer that imports the type through a barrel, the method that implements a member, and not one the type does not declare', async () => {
    const consumer = 'packages/lib/src/real.ts';
    checkout({
      ...SCANNER,
      'packages/lib/src/barrel.ts': "export type { Scanner } from './native.js';\n",
      [consumer]: "import type { Scanner } from './barrel.js';\n\nexport class Real implements Scanner {\n  resolveThings(root: string) { return [root]; }\n  helper() { return 1; }\n}\n",
    });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const { code, out } = await run(['ask', 'uses', '--name', 'Scanner', '--file', 'packages/lib/src/native.ts', '--consumer', consumer]);
    expect(code).toBe(EXIT_CLEAN);
    expect(out).toContain('  3: export class Real implements Scanner {\n  4: resolveThings(root: string) { return [root]; }\n');
    expect(out).not.toMatch(/^ {2}5: /m);
  });

  it('lists, in a consumer, the method that implements a member of a type exported under another name', async () => {
    const consumer = 'packages/lib/src/real.ts';
    checkout({
      ...SCANNER,
      'packages/lib/src/shapes.ts': 'interface Internal {\n  resolveThings(root: string): string[];\n}\nexport type { Internal as Public };\n',
      [consumer]: "import type { Public } from './shapes.js';\n\nexport class Real implements Public {\n  resolveThings(root: string) { return [root]; }\n  helper() { return 1; }\n}\n",
    });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const { code, out } = await run(['ask', 'uses', '--name', 'Public', '--file', 'packages/lib/src/shapes.ts', '--consumer', consumer]);
    expect(code).toBe(EXIT_CLEAN);
    expect(out).toContain('  3: export class Real implements Public {\n  4: resolveThings(root: string) { return [root]; }\n');
    expect(out).not.toMatch(/^ {2}5: /m);
  });

  it('refuses a name nothing publishes, saying no source index is published, when the source index is gone', async () => {
    const root = checkout(SCANNER);
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);
    rmSync(sourceIndexPath(root));

    const { code, out, err } = await run(['ask', 'uses', '--name', 'resolveThings']);
    expect(code).toBe(EXIT_OPERATOR);
    expect(out).toBe('');
    expect(err).toMatch(/^`docs_uses` reads the source index, and no source index is published; run `variance index`$/m);
  });
});
