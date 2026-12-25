# SCIP's TypeScript indexer follows names no further than we do, and values further

**Date:** 2026-12-25

`scip-typescript` turns a TypeScript project into a SCIP index, the file
Sourcegraph reads to answer "go to definition" and "find references". The
question here is what Variance Authority can learn from it.

**There is little to learn about names, and one thing to fix about values.** For
"who uses this exported function", `variance ask uses` already names every line
the TypeScript checker names in the case measured below, and needs no install
and no `allowJs`. The checker pulls ahead on members, such as `props.size`,
because it knows the type of every value. Most of that difference is a boundary
this project chose. One part breaks the rule the answer itself states. When an
imported variable writes its own type, as in `const sliderClasses: SliderClasses
= …`, the answer's rule covers its member reads, and the answer omits them. That
is the largest single group of missed reads in Material UI, and the index
already stores every one of those reads.

`scip-typescript` was not installed or run. What is said about it is read from
its source at
[`a5c1dc2`](https://github.com/sourcegraph/scip-typescript/tree/a5c1dc2f409da61a18923fa064ab984a4afdbe26),
seven commits after v0.6.2, and from the SCIP schema at
[`a554fa9`](https://github.com/scip-code/scip/tree/a554fa9298e9406e7c3afba8aaf379c6418f7e60).
The counts below come from TypeScript 5.9.3's own checker, which is what the
indexer asks too. They show what a checker can answer, not what the indexer
printed.

## How it works

**The answers are the compiler's.** Each project becomes one
[`ts.createProgram` with its checker](https://github.com/sourcegraph/scip-typescript/blob/a5c1dc2f409da61a18923fa064ab984a4afdbe26/src/ProjectIndexer.ts#L161-L162),
and the indexer
[visits every node](https://github.com/sourcegraph/scip-typescript/blob/a5c1dc2f409da61a18923fa064ab984a4afdbe26/src/FileIndexer.ts#L123-L137)
of every file the tsconfig lists. For each identifier it asks for the symbol,
and
[follows an import to what it finally names](https://github.com/sourcegraph/scip-typescript/blob/a5c1dc2f409da61a18923fa064ab984a4afdbe26/src/FileIndexer.ts#L139-L180),
in code its comment says is based on TypeScript's own go-to-definition.
Re-exports, default exports, `paths` and JavaScript files therefore work as the
project's tsconfig makes them work.

**A symbol is a path.** Its name is the npm package, the version, the file's
path in the package and the name inside the file. The package comes from
[the nearest `package.json` that has a name](https://github.com/sourcegraph/scip-typescript/blob/a5c1dc2f409da61a18923fa064ab984a4afdbe26/src/Packages.ts#L36-L90).
Two indexes can be joined by that string alone, which is the purpose of the
format. The cost is that moving a file or releasing a version renames every
symbol in it.

- An import has no symbol of its own. Its line is recorded as
  [a reference to the final definition](https://github.com/sourcegraph/scip-typescript/blob/a5c1dc2f409da61a18923fa064ab984a4afdbe26/snapshots/output/syntax/src/import.ts).
- A declaration that yields no name becomes
  [a local symbol](https://github.com/sourcegraph/scip-typescript/blob/a5c1dc2f409da61a18923fa064ab984a4afdbe26/src/FileIndexer.ts#L785-L794),
  and SCIP
  [scopes a local to its document](https://github.com/scip-code/scip/blob/a554fa9298e9406e7c3afba8aaf379c6418f7e60/scip.proto#L188-L189).
  By this reading, not by a run, the importers of an anonymous `export default
  function () {}` cannot be joined to it.
- Another workspace's reference carries
  [the path the compiler landed on](https://github.com/sourcegraph/scip-typescript/blob/a5c1dc2f409da61a18923fa064ab984a4afdbe26/snapshots/output/npm-workspaces/packages/b/src/b.ts).
  It is `src/a.ts` in their fixture because the fixture's tsconfig points there.
  A package resolved to `dist/a.d.ts` would get a different name for the same
  function. This too is read, not run.

**What it covers is what the tsconfig lists.** Only
[files in the project's `fileNames`](https://github.com/sourcegraph/scip-typescript/blob/a5c1dc2f409da61a18923fa064ab984a4afdbe26/src/ProjectIndexer.ts#L174-L184)
are written, so JavaScript needs `allowJs`, which it
[turns on itself only for a `jsconfig.json`](https://github.com/sourcegraph/scip-typescript/blob/a5c1dc2f409da61a18923fa064ab984a4afdbe26/src/main.ts#L241-L253).
[Project references are indexed first](https://github.com/sourcegraph/scip-typescript/blob/a5c1dc2f409da61a18923fa064ab984a4afdbe26/src/main.ts#L153-L162).
A project with no tsconfig is
[printed and skipped](https://github.com/sourcegraph/scip-typescript/blob/a5c1dc2f409da61a18923fa064ab984a4afdbe26/src/main.ts#L139-L145),
a file over 1 MB is
[printed and skipped](https://github.com/sourcegraph/scip-typescript/blob/a5c1dc2f409da61a18923fa064ab984a4afdbe26/src/FileIndexer.ts#L74-L88),
and an exception in one file is
[printed and the run continues](https://github.com/sourcegraph/scip-typescript/blob/a5c1dc2f409da61a18923fa064ab984a4afdbe26/src/ProjectIndexer.ts#L249-L256).
None of the three is written into the index, so a reader of the index cannot see
the hole.

**It writes one file, from the beginning, every time.** Each document is
[appended as its own message](https://github.com/sourcegraph/scip-typescript/blob/a5c1dc2f409da61a18923fa064ab984a4afdbe26/src/main.ts#L57-L62),
so writing needs little memory. Nothing is kept between runs: the caches are
[in memory](https://github.com/sourcegraph/scip-typescript/blob/a5c1dc2f409da61a18923fa064ab984a4afdbe26/src/ProjectIndexer.ts#L68-L122),
and there is no content digest. Projects run
[one after another](https://github.com/sourcegraph/scip-typescript/blob/a5c1dc2f409da61a18923fa064ab984a4afdbe26/src/main.ts#L84-L98).
Their README
[documents running out of heap](https://github.com/sourcegraph/scip-typescript/blob/a5c1dc2f409da61a18923fa064ab984a4afdbe26/README.md#L102-L127)
on large codebases, and suggests a slower mode with less cache or a 16 GB heap.
It gives no measured time or size.

**A consumer inverts it.** The index lists occurrences by document. To find
references, something must turn that into a list by symbol. The `scip` command's
own SQLite conversion stores
[occurrences in compressed chunks of 200](https://github.com/scip-code/scip/blob/a554fa9298e9406e7c3afba8aaf379c6418f7e60/cmd/scip/convert.go#L26)
and
[a table of which chunk mentions which symbol](https://github.com/scip-code/scip/blob/a554fa9298e9406e7c3afba8aaf379c6418f7e60/cmd/scip/convert.go#L176-L210).

**It has no answer to "who calls".** The schema's roles are
[definition, import, read, write, generated, test and forward definition](https://github.com/scip-code/scip/blob/a554fa9298e9406e7c3afba8aaf379c6418f7e60/scip.proto#L524-L546).
There is none for a call. `scip-typescript` sets
[only the definition role](https://github.com/sourcegraph/scip-typescript/blob/a5c1dc2f409da61a18923fa064ab984a4afdbe26/src/FileIndexer.ts#L238-L267),
so a call, an import and a function passed as a value are all plain references.

## The two readings side by side

### A function: `capitalize` in Material UI

Material UI is at `8f19b1009b`, the commit
[the performance page](../../performance.md) uses. `capitalize` is a default
export in a `.ts` file. It reaches its users through `export { default } from`,
a `paths` alias and a `.js` file that imports it and exports it again.

| | Lines that use it |
| --- | --- |
| The checker, over the `mui-material` project | 130, every one a call |
| `variance ask uses` | the same 130, and 12 more |

The checker names no line that `variance` leaves out. Of the 12, five are in the
docs and seven in packages or tests outside that project. `variance` also lists
five lines where a namespace holding `capitalize` is passed on whole, and says
that they *may* read it. The root tsconfig sets `allowJs`. On a small copy of
the same chain, the checker without `allowJs` lost every place in a `.js` file.

The checker did win one line on that copy: a call through `const capitalize =
require('./capitalize').default`. `variance` lists the `require` line, not the
later call.

### A member: `sliderClasses.valueLabelOpen`

The checker was asked about every `value.member` in a project whose member is
declared in the repository, without `this.member`. Each was looked up in what
`variance` records for that line.

| | Material UI, `mui-material` | Kibana, `dashboard` plugin |
| --- | --- | --- |
| Member reads the checker resolves | 6,960 | 3,180 |
| Recorded by `variance` | 221 (3%) | 542 (17%) |
| Missed: imported variable that writes its type | 2,107 | 345 |
| Missed: member of a member whose type is written | 1,443 | 469 |
| Missed: destructured value | 1,123 | 358 |
| Missed: result of a call whose return type is written | 588 | 530 |
| Missed: everything else | 1,478 | 936 |

Three limits on these counts:

- They are upper bounds for a fix. A member can be declared on a type that the
  written one extends.
- 1,623 of the 2,107 are in tests, and 1,289 of the 2,107 read a variable named
  `classes`. In Kibana 121 of 345 are in tests, and the variable read most is
  `coreServices`, so the group is not one project's habit.
- Kibana is at `243e962bf8` with no dependencies installed, so values typed by a
  package there are not counted.

JSX attributes are not in the table. The checker needs a separate question for
them, and this script does not ask it.

The first missed row is a gap in the rule `variance` states. Its answer says
[a use is listed "where the value's type is written, on its line or on the value's declaration"](https://github.com/Variance-Authority/variance-authority/blob/41ea44114/packages/sense/native/src/help_uses_kept.rs#L180).
[`sliderClasses.ts:67`](https://github.com/mui/material-ui/blob/8f19b1009bcf46699ddcaaecfb0c42e51ee15ac9/packages/mui-material/src/Slider/sliderClasses.ts#L67)
declares `const sliderClasses: SliderClasses`, and
[`SliderValueLabel.tsx:13`](https://github.com/mui/material-ui/blob/8f19b1009bcf46699ddcaaecfb0c42e51ee15ac9/packages/mui-material/src/Slider/SliderValueLabel.tsx#L13)
reads `sliderClasses.valueLabelOpen`. Asked about
`SliderClasses.valueLabelOpen`, it says that no line uses it.

## Each difference, and what it is

| They have, we do not | What it is |
| --- | --- |
| Reads through an imported variable that writes its type | A gap in our own rule, shown above |
| Reads through inferred types, JSX attributes, `extends` | A decided boundary. [#423](https://github.com/Variance-Authority/variance-authority/pull/423) built nine such cases and was closed: `variance` does not copy the checker or run it, and names where to ask instead |
| A symbol for every local variable and parameter | A trade-off. The question here is about names other files can reach |
| Exact columns, checker signatures, `@deprecated` at each use | A trade-off. An editor needs a column, and an agent opens a line |
| A published format, and symbols that join across repositories | A trade-off. Nobody has asked for a join between repositories |

| We have, they do not | Why it matters |
| --- | --- |
| A parse kept by content digest | A new index of Material UI takes 586 ms, and 320 ms after four edits ([performance](../../performance.md)). Theirs starts over, and no time of theirs is known here |
| [An index CI publishes and checkouts complete](../../sharing.md) | A SCIP file can be shared too, but the next commit needs a whole new one |
| `dist` read as [the source it came from](../adr/0080-built-output-is-read-as-its-source.md) | One function has one name, built or not |
| Files outside any tsconfig, and other languages, in one graph | The 12 extra `capitalize` lines |
| Holes stated in the answer | A skipped file is visible to the reader, not only in a CI log |
| Which tests ran each line | A compiler has no such fact |

The compiler has a price in memory and reuse that this design avoids. Loading
the Kibana plugin's 491 files made the checker load 16,355. What a file's index
says depends on the types of everything it imports, so its own digest is not
enough to reuse it. `variance` stores what one file's text says and joins files
when asked, which is why an unchanged file stays valid.

## What to take, by value

1. **Join a member read to the type its imported variable writes.** Value: the
   largest group of missed reads in Material UI, up to 2,107 of 6,739, and 345
   of 2,638 in the Kibana plugin. Cost: a few days. For all 2,107 and all 345,
   the index already stores
   [the read, its line and its import](https://github.com/Variance-Authority/variance-authority/blob/41ea44114/packages/sense/src/cache.ts#L76-L105).
   It lacks the type an exported variable writes, as a stored name, and
   [the query that joins uses](https://github.com/Variance-Authority/variance-authority/blob/41ea44114/packages/sense/native/src/help_members.rs#L249)
   needs one more step. The index format changes. No type is inferred. #423
   leaves to TypeScript a type the source does not write *on the binding*, and
   here the variable's own declaration writes it, in another file. Whether that
   is inside the line is for the idea review of
   [#3127](https://github.com/Variance-Authority/variance-authority/issues/3127).
   If it is not, the answer's sentence has to change.
2. **Then consider the written return type of a called function.** Value: up to
   588 and 530 reads. Cost: medium, and a decision first, because today's answer
   calls these inferred. The type is written, but on the function and not on the
   value. Following members of members would be the next step after that, and it
   is where a checker begins. It is not proposed.
3. **Fixtures annotated in place.** SCIP tests an indexer with
   [source files that carry the expected answer under each name](https://github.com/scip-code/scip/blob/a554fa9298e9406e7c3afba8aaf379c6418f7e60/docs/CLI.md).
   Value: a resolver case that reads at a glance. Cost: small. No failure here
   traces to a fixture that was hard to read, so it waits for one.

Not worth taking now:

- **A mark for a call.** SCIP has none to copy, and all 130 checked `capitalize`
  lines are calls, so it would have added nothing in this case.
- **Writing or reading SCIP.** It would need columns the index does not keep and
  names that carry a path and a version. Nobody has asked for it.
- **A checker behind `ask uses`.** #423 decided it. The hand-over that names the
  lines to check is already planned in
  [#707](https://github.com/Variance-Authority/variance-authority/issues/707).

## How it was measured

The counts were taken on 2026-12-25, with this repository at `41ea44114`, and
were the same each time they were run. Material UI was a clone with no
dependencies installed when `variance` read it, and a checkout with them when
the checker did. `<typescript>` is any TypeScript 5.9.3 package. Version 7 does
not export `createProgram` from its main entry. The small copy without `allowJs`
is one default-exported function in a `.ts` file, reached through `export {
default } from`, a `paths` alias, `require` and a `.js` file that imports it and
exports it again.

```bash
variance index && variance ask uses --name capitalize --file packages/mui-utils/src/capitalize/capitalize.ts --limit 1000
variance ask uses --name SliderClasses.valueLabelOpen
node call-lines.cjs <typescript> <material-ui>
node member-reads.mjs <typescript> <variance> <material-ui> packages/mui-material/tsconfig.json packages/
node member-reads.mjs <typescript> <variance> <kibana> src/platform/plugins/shared/dashboard/tsconfig.json src/platform/plugins/shared/dashboard/ tsconfig.base.json
```

<details><summary><code>call-lines.cjs</code></summary>

```js
// node call-lines.cjs <typescript 5.9.3> <Material UI checkout>
const path = require('node:path');
const ts = require(process.argv[2]);
const root = process.argv[3];
const declared = path.join(root, 'packages/mui-utils/src/capitalize/capitalize.ts');
const config = path.join(root, 'packages/mui-material/tsconfig.json');
const { fileNames, options } = ts.parseJsonConfigFileContent(ts.readConfigFile(config, ts.sys.readFile).config, ts.sys, path.dirname(config), undefined, config);
const program = ts.createProgram(fileNames, { ...options, noEmit: true });
const checker = program.getTypeChecker();
const calls = new Set();
const values = new Set();
for (const file of program.getSourceFiles()) {
  if (!file.fileName.startsWith(`${root}/packages/`) || file.fileName.includes('/node_modules/')) continue;
  const visit = (node) => {
    ts.forEachChild(node, visit);
    if (!ts.isIdentifier(node)) return;
    let symbol = checker.getSymbolAtLocation(node);
    if (symbol && symbol.flags & ts.SymbolFlags.Alias) symbol = checker.getAliasedSymbol(symbol);
    const found = symbol?.valueDeclaration;
    if (!found || !ts.isFunctionDeclaration(found) || found.getSourceFile().fileName !== declared) return;
    const { parent } = node;
    if (parent === found || ts.isImportSpecifier(parent) || ts.isImportClause(parent) || ts.isExportSpecifier(parent) || ts.isExportAssignment(parent)) return;
    const line = `${path.relative(root, file.fileName)}:${file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1}`;
    (ts.isCallExpression(parent) && parent.expression === node ? calls : values).add(line);
  };
  visit(file);
}
console.log(calls.size, 'lines call it,', values.size, 'lines pass it as a value');
console.log([...calls].sort().join('\n'));
```

</details>

<details><summary><code>member-reads.mjs</code></summary>

```js
// node member-reads.mjs <typescript 5.9.3> <built variance checkout> <repo> <tsconfig> <scope> [base tsconfig]
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const [, , typescript, variance, root, config, scope, base] = process.argv;
const ts = createRequire(import.meta.url)(typescript);
const { readModule } = await import(pathToFileURL(path.join(variance, 'packages/sense/dist/read.js')));

const configPath = path.join(root, config);
const raw = ts.readConfigFile(configPath, ts.sys.readFile).config;
if (base) raw.extends = path.join(root, base);
const { fileNames, options } = ts.parseJsonConfigFileContent(raw, ts.sys, path.dirname(configPath), undefined, configPath);
const program = ts.createProgram(fileNames, { ...options, noEmit: true, incremental: false, composite: false });
const checker = program.getTypeChecker();

const { SyntaxKind: K } = ts;
const MEMBERS = new Set([K.PropertySignature, K.MethodSignature, K.PropertyDeclaration, K.MethodDeclaration, K.GetAccessor, K.SetAccessor]);
const inRepo = (node) => {
  const file = node.getSourceFile().fileName;
  return file.startsWith(root) && !file.includes('/node_modules/');
};
const isNamed = (type) => type && (ts.isTypeReferenceNode(type) || (ts.isUnionTypeNode(type) && type.types.some(ts.isTypeReferenceNode)));
const written = (type) => (isNamed(type) ? 'type written' : 'inferred or other type');

// Where the value a member is read from gets its type.
function origin(value) {
  while (ts.isParenthesizedExpression(value) || ts.isNonNullExpression(value)) value = value.expression;
  if (value.kind === K.ThisKeyword) return 'this';
  if (ts.isAsExpression(value)) return 'cast';
  if (ts.isNewExpression(value)) return 'new C()';
  if (ts.isCallExpression(value)) return `call, return ${written(checker.getResolvedSignature(value)?.declaration?.type)}`;
  if (ts.isPropertyAccessExpression(value)) return `member chain, member ${written(checker.getSymbolAtLocation(value.name)?.declarations?.[0]?.type)}`;
  if (!ts.isIdentifier(value)) return 'other';
  let symbol = checker.getSymbolAtLocation(value);
  if (symbol && symbol.flags & ts.SymbolFlags.Alias) symbol = checker.getAliasedSymbol(symbol);
  const declared = symbol?.valueDeclaration;
  if (!declared) return 'other';
  if (ts.isParameter(declared)) return `parameter, ${written(declared.type)}`;
  if (ts.isBindingElement(declared)) return 'destructured';
  if (!ts.isVariableDeclaration(declared)) return 'other';
  const imported = declared.getSourceFile() === value.getSourceFile() ? '' : 'imported ';
  if (declared.type || !declared.initializer) return `${imported}variable, ${written(declared.type)}`;
  return `variable = ${origin(declared.initializer)}`;
}

const count = { reads: 0, listed: 0, importedInTests: 0 };
const listed = {};
const missed = {};
for (const file of program.getSourceFiles()) {
  if (file.isDeclarationFile || !file.fileName.startsWith(path.join(root, scope)) || file.fileName.includes('/node_modules/')) continue;
  const ours = new Set((readModule(file.fileName, file.text).memberUses ?? []).map((use) => `${use.name}:${use.line}`));
  const seen = new Set();
  const visit = (node) => {
    if (ts.isPropertyAccessExpression(node) && ts.isIdentifier(node.name)) read(node);
    ts.forEachChild(node, visit);
  };
  const read = ({ name, expression }) => {
    if (!checker.getSymbolAtLocation(name)?.declarations?.some((one) => MEMBERS.has(one.kind) && inRepo(one))) return;
    const key = `${name.text}:${file.getLineAndCharacterOfPosition(name.getStart(file)).line + 1}`;
    if (seen.has(key)) return;
    seen.add(key);
    const from = origin(expression);
    if (from === 'this') return;
    count.reads += 1;
    const into = ours.has(key) ? listed : missed;
    into[from] = (into[from] ?? 0) + 1;
    if (into === listed) count.listed += 1;
    else if (from === 'imported variable, type written' && /\.(test|spec)\.|\/test\//.test(file.fileName)) count.importedInTests += 1;
  };
  visit(file);
}
console.log(JSON.stringify({ typescript: ts.version, ...count, namesListed: listed, namesMissed: missed }, null, 1));
```

</details>
