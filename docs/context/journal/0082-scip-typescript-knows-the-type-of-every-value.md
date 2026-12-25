# SCIP's TypeScript indexer knows the type of every value, and we know only the written ones

**Date:** 2026-12-25

**From `scip-typescript` there is little to learn about names, and one thing to
fix about values.** It is the tool that turns a TypeScript project into a SCIP
index, the file Sourcegraph reads to answer "go to definition" and "find
references". For "who uses this exported function", `variance ask uses` named
every line the TypeScript checker named for `capitalize` in Material UI. It did
so without an install, and it reads JavaScript whatever the tsconfig says. On a
small copy of the same chain the checker named one line more, a call through a
variable set by `require`. The checker pulls ahead on members, such as
`props.size`, because it knows the type of every value. Most of that difference
is a boundary this project chose. One part is not: an imported variable that
writes its own type, as in `const sliderClasses: SliderClasses = …`. The answer
says it lists a use where the type is written "on the value's declaration", and
it leaves these uses out. They are the largest of the groups missed in Material
UI, mostly in tests, and 13% of the reads missed in Kibana's dashboard. The
index already stores every one of those reads, and
[#3127](https://github.com/Variance-Authority/variance-authority/issues/3127)
holds the fix.

`scip-typescript` was not installed or run. What is said about it is read from
its source at
[`a5c1dc2`](https://github.com/sourcegraph/scip-typescript/tree/a5c1dc2f409da61a18923fa064ab984a4afdbe26),
seven commits after v0.6.2, and from the SCIP schema at
[`a554fa9`](https://github.com/scip-code/scip/tree/a554fa9298e9406e7c3afba8aaf379c6418f7e60).
The counts below come from TypeScript's own checker, which is what the indexer
asks too. They were taken with 5.9.3, and with 6.0.3,
[the version it depends on](https://github.com/sourcegraph/scip-typescript/blob/a5c1dc2f409da61a18923fa064ab984a4afdbe26/package.json#L47),
every `capitalize` line and every member count was the same. They show what a
checker can answer, not what the indexer printed.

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
are written. JavaScript therefore needs `allowJs`, the compiler option that lets
a project include `.js` files. The indexer turns it on itself in three cases:
[a `jsconfig.json` that has `compilerOptions`](https://github.com/sourcegraph/scip-typescript/blob/a5c1dc2f409da61a18923fa064ab984a4afdbe26/src/main.ts#L241-L253),
[a project with `.svelte` files](https://github.com/sourcegraph/scip-typescript/blob/a5c1dc2f409da61a18923fa064ab984a4afdbe26/src/main.ts#L211-L219),
and a folder with no TypeScript when
[`--infer-tsconfig`](https://github.com/sourcegraph/scip-typescript/blob/a5c1dc2f409da61a18923fa064ab984a4afdbe26/src/inferTsconfig.ts#L10-L14)
writes the config.
[Project references are indexed first](https://github.com/sourcegraph/scip-typescript/blob/a5c1dc2f409da61a18923fa064ab984a4afdbe26/src/main.ts#L153-L162).
Without `--infer-tsconfig`, a project with no tsconfig is
[printed and skipped](https://github.com/sourcegraph/scip-typescript/blob/a5c1dc2f409da61a18923fa064ab984a4afdbe26/src/main.ts#L139-L145),
a file over 1 MB is
[printed and skipped](https://github.com/sourcegraph/scip-typescript/blob/a5c1dc2f409da61a18923fa064ab984a4afdbe26/src/FileIndexer.ts#L74-L88),
and an exception in one file is
[printed, and what was found before it is still written](https://github.com/sourcegraph/scip-typescript/blob/a5c1dc2f409da61a18923fa064ab984a4afdbe26/src/ProjectIndexer.ts#L249-L262).
None of the three is recorded in the index, so a reader of the index cannot see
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
own SQLite conversion, marked experimental, stores
[occurrences in compressed chunks of 200](https://github.com/scip-code/scip/blob/a554fa9298e9406e7c3afba8aaf379c6418f7e60/cmd/scip/convert.go#L26)
and
[a table of which chunk mentions which symbol](https://github.com/scip-code/scip/blob/a554fa9298e9406e7c3afba8aaf379c6418f7e60/cmd/scip/convert.go#L176-L210).

**It does not mark a call.** The schema's roles are
[definition, import, read, write, generated, test and forward definition](https://github.com/scip-code/scip/blob/a554fa9298e9406e7c3afba8aaf379c6418f7e60/scip.proto#L524-L546),
and `scip-typescript` sets
[only the definition role](https://github.com/sourcegraph/scip-typescript/blob/a5c1dc2f409da61a18923fa064ab984a4afdbe26/src/FileIndexer.ts#L238-L267).
A call, an import and a function passed as a value are all plain references. The
schema does offer a way to the function *around* a reference. A definition can
carry
[the range of its whole body, for call hierarchies among other uses](https://github.com/scip-code/scip/blob/a554fa9298e9406e7c3afba8aaf379c6418f7e60/scip.proto#L747-L751),
and the indexer
[writes it for functions, methods and classes](https://github.com/sourcegraph/scip-typescript/blob/a5c1dc2f409da61a18923fa064ab984a4afdbe26/src/FileIndexer.ts#L270-L304).
A consumer can derive "which functions mention `capitalize`" from that. It
cannot tell which of them call it.

## The two readings side by side

### A function: `capitalize` in Material UI

Material UI is at `8f19b1009b`, the commit
[the performance page](../../performance.md) uses. `capitalize` is a default
export in a `.ts` file. It reaches its users through `export { default } from`,
a `paths` alias, which is a tsconfig rule that maps an import name to a folder,
and a `.js` file that imports it and exports it again.

| | Lines that use it |
| --- | --- |
| The checker, over the `mui-material` tsconfig | 130, every one a call |
| The checker, over the root tsconfig | 141, every one a call |
| `variance ask uses` | the same 141, and one more |

The checker names no line that `variance` leaves out. A package's own tsconfig
misses 11 lines in the docs and in other packages, and the root one finds them.
The last line is in
[a docs example in JavaScript](https://github.com/mui/material-ui/blob/8f19b1009bcf46699ddcaaecfb0c42e51ee15ac9/docs/data/material/customization/palette/ManuallyProvidePaletteColor.js#L30)
that no tsconfig lists. `variance` also lists five lines that pass on, whole, an
`import * as` namespace holding `capitalize`, and says that they *may* read it.
Material UI's root tsconfig sets `allowJs`. On a small copy of the same chain,
the checker without `allowJs` lost every place in a `.js` file, and a call in a
`.ts` file that imports the function through a `.js` one.

The checker did win one line on that copy: a call through `const capitalize =
require('./capitalize').default`. `variance` lists the `require` line, not the
later call.

### A member: `sliderClasses.valueLabelOpen`

The checker was asked about every `value.member` in a project whose member is
declared in the repository, without `this.member`, and one member on one line
counts once. A read is tied when `variance` stored it, while parsing the file,
with a type that has that same member. The checker looked up the type's name for
this comparison. `ask uses` answers from the stored uses, and it was not run
once per member.

| | Material UI, `mui-material` | Kibana, `dashboard` plugin |
| --- | --- | --- |
| Member reads the checker resolves | 6,973 | 3,196 |
| Tied to a type by `variance` | 165 (2%) | 530 (17%) |
| Missed: imported variable that writes its type | 2,111 | 347 |
| Missed: member of a member whose type is written | 1,443 | 473 |
| Missed: destructured value | 1,128 | 360 |
| Missed: result of a call whose return type is written | 588 | 531 |
| Missed: type written on the variable or parameter itself | 70 | 25 |
| Missed: everything else | 1,468 | 930 |

"Member of a member" is a read such as `props.user.name`, where the type of
`props` writes `user: User`. "Destructured" is `const { user } = props` and then
`user.name`. Where the type is on the variable or parameter itself, 54 of the 70
in Material UI and 10 of the 25 in Kibana write it through a utility type:
`tokens: Required<Tokens>` is stored as a use of `Required`. The answer says
that it leaves utility types out.

Four limits on these counts:

- The tied row is generous. In 10 of the 165 reads and 102 of the 530, the
  written type gets the member from another type, such as one it extends.
  `ask uses` does not follow `extends`, so asking about the member where it is
  declared leaves those reads out.
- The first missed row is close to what a fix would add. The written type itself
  declares the member in 2,108 of the 2,111 reads and 302 of the 347. In the
  rest the member comes from another type, such as one it extends. The other
  rows were not checked this way.
- 1,624 of the 2,111 are in tests, and 1,289 of the 2,111 read a variable named
  `classes`. In Kibana 121 of 347 are in tests, and the variable read most is
  `coreServices`, so the group is not one project's habit.
- Kibana is at `243e962bf8` with no dependencies installed, so values typed by a
  package there are not counted.

JSX attributes are not in the table. The checker needs a separate question for
them, and this script does not ask it.

The first missed row is where the answer's words and its behaviour disagree. It
says
[a use is listed "where the value's type is written, on its line or on the value's declaration"](https://github.com/Variance-Authority/variance-authority/blob/41ea44114/packages/sense/native/src/help_uses_kept.rs#L180).
[Material UI's `sliderClasses.ts`](https://github.com/mui/material-ui/blob/8f19b1009bcf46699ddcaaecfb0c42e51ee15ac9/packages/mui-material/src/Slider/sliderClasses.ts#L67)
declares `const sliderClasses: SliderClasses`, and
[its `SliderValueLabel.tsx`](https://github.com/mui/material-ui/blob/8f19b1009bcf46699ddcaaecfb0c42e51ee15ac9/packages/mui-material/src/Slider/SliderValueLabel.tsx#L13)
reads `sliderClasses.valueLabelOpen`. Asked about
`SliderClasses.valueLabelOpen`, it says that no line uses it.

## Each difference, and what it is

| They have, we do not | What it is |
| --- | --- |
| Reads through an imported variable that writes its type | A gap against what our own answer says, shown above |
| Reads through inferred types, JSX attributes, `extends` | A decided boundary. [#423](https://github.com/Variance-Authority/variance-authority/pull/423) built nine such cases and was closed: `variance` does not copy the checker or run it, and names where to ask instead |
| A symbol for every local variable and parameter | A trade-off. The question here is about names other files can reach |
| Exact columns, checker signatures, `@deprecated` at each use | A trade-off. An editor needs a column, and an agent opens a line |
| A published format, and symbols that join across repositories | A trade-off. Nobody has asked for a join between repositories |

| We have, they do not | Why it matters |
| --- | --- |
| A parse kept by content digest | On an M4 Max, indexing the whole Material UI checkout from nothing took 586 ms, and 320 ms after four edits ([performance](../../performance.md)). Theirs starts over, and no time of theirs is known here |
| [An index CI can publish and checkouts complete](../../sharing.md), off by default | A SCIP file can be shared too, but the next commit needs a whole new one |
| `dist` read as [the source it came from](../adr/0080-built-output-is-read-as-its-source.md) | One function has one name, built or not |
| Files no tsconfig lists, and [other languages](../../agent-questions.md), in one graph | The one extra `capitalize` line, and no tsconfig to choose |
| [Holes stated](../../source.md#limits) in the answer | A skipped file is visible to the reader, not only in a CI log |
| [Which tests ran each line](../../execution-record.md) | A compiler has no such fact |

The compiler has a price in time, memory and reuse that this design avoids. On
an M4 Max with TypeScript 5.9.3, the `capitalize` script took 7 s and 1.8 GB for
the `mui-material` tsconfig. For the root one it took 46 s and 5.4 GB, and it
ran out of memory at Node's default heap of about 4 GB. Each is one run, taken
side by side, of a script that loads the project and asks about one name. It is
not a time for `scip-typescript`, which does more. Loading the Kibana plugin's
491 files made the checker load 16,355.

Reuse is the harder part. What a file's index says depends on the types of
everything it imports, so its own digest is not enough to reuse it. `variance`
stores what one file's text says and joins files when asked, which is why an
unchanged file stays valid.

## What to take, by value

1. **Join a member read to the type its imported variable writes.** Value: 2,111
   of the 6,808 missed reads in Material UI, 77% of them in tests, and 347 of
   2,666 in the Kibana plugin. Cost: medium. It takes one more stored fact, one
   more step in a join and a new index format. For all 2,111 and all 347, the
   index already stores
   [the read, its line and its import](https://github.com/Variance-Authority/variance-authority/blob/41ea44114/packages/sense/src/cache.ts#L76-L105).
   It lacks the type an exported variable writes, as a stored name, and
   [the query that joins uses](https://github.com/Variance-Authority/variance-authority/blob/41ea44114/packages/sense/native/src/help_members.rs#L249)
   needs to follow the import of the value. No type is inferred.
   [#3127](https://github.com/Variance-Authority/variance-authority/issues/3127)
   holds the brief, and its review passed it: the variable's own declaration
   writes the type, so it is inside the line #423 drew.
2. **Then consider the written return type of a called function.** Value: up to
   588 and 531 reads. Cost: medium, and a decision first. The type is written,
   but on the function and not on the value, and #423 left to TypeScript a use
   whose type the source does not spell on the binding. Following members of
   members would be the next step after that, and it is where a checker begins.
   It is not proposed.
3. **Fixtures annotated in place.** SCIP tests an indexer with
   [source files that carry the expected answer under each name](https://github.com/scip-code/scip/blob/a554fa9298e9406e7c3afba8aaf379c6418f7e60/docs/CLI.md).
   Value: a resolver case that reads at a glance. Cost: small. No failure here
   traces to a fixture that was hard to read, so it waits for one.

Not worth taking now:

- **A mark for a call.** SCIP has none to copy, and all 141 `capitalize` lines
  the checker found are calls, so it would have added nothing in this case.
- **Writing or reading SCIP.** It would need columns the index does not keep and
  names that carry a path and a version. Nobody has asked for it.
- **A checker behind `ask uses`.** #423 decided it. A printed search command
  that finds candidate lines by the member's name, for TypeScript to sort out,
  is already planned in
  [#707](https://github.com/Variance-Authority/variance-authority/issues/707).

## How it was measured

The counts were taken on 2026-12-25, with this repository at `41ea44114`, and
the member counts were the same on every run. Material UI was a clone with no
dependencies installed when `variance` read it, and a checkout with them when
the checker did. `<typescript>` is a TypeScript 5.9.3 or 6.0.3 package. Version
7 does not export `createProgram` from its main entry. The small copy without
`allowJs` is one default-exported function in a `.ts` file, reached through
`export { default } from`, a `paths` alias, `require` and a `.js` file that
imports it and exports it again.

```bash
variance index && variance ask uses --name capitalize --file packages/mui-utils/src/capitalize/capitalize.ts --limit 1000
variance ask uses --name SliderClasses.valueLabelOpen
/usr/bin/time -l node call-lines.cjs <typescript> <material-ui> packages/mui-material/tsconfig.json
/usr/bin/time -l node --max-old-space-size=16384 call-lines.cjs <typescript> <material-ui> tsconfig.json
node member-reads.mjs <typescript> <variance> <material-ui> packages/mui-material/tsconfig.json packages/
node member-reads.mjs <typescript> <variance> <kibana> src/platform/plugins/shared/dashboard/tsconfig.json src/platform/plugins/shared/dashboard/ tsconfig.base.json
```

<details><summary><code>call-lines.cjs</code></summary>

```js
// node call-lines.cjs <typescript 5.9.3> <Material UI checkout> <tsconfig>
const path = require('node:path');
const ts = require(process.argv[2]);
const root = process.argv[3];
const declared = path.join(root, 'packages/mui-utils/src/capitalize/capitalize.ts');
const config = path.join(root, process.argv[4]);
const { fileNames, options } = ts.parseJsonConfigFileContent(ts.readConfigFile(config, ts.sys.readFile).config, ts.sys, path.dirname(config), undefined, config);
const program = ts.createProgram(fileNames, { ...options, noEmit: true });
const checker = program.getTypeChecker();
const calls = new Set();
const values = new Set();
for (const file of program.getSourceFiles()) {
  if (!file.fileName.startsWith(`${root}/`) || file.fileName.includes('/node_modules/')) continue;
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

// Whether the type a variable writes declares the member itself, and not a type it extends.
function declaredOnWrittenType(value, name) {
  let symbol = checker.getSymbolAtLocation(value);
  if (symbol.flags & ts.SymbolFlags.Alias) symbol = checker.getAliasedSymbol(symbol);
  const { type } = symbol.valueDeclaration;
  return (ts.isUnionTypeNode(type) ? type.types.filter(ts.isTypeReferenceNode) : [type]).some((one) => {
    let named = checker.getSymbolAtLocation(one.typeName);
    if (named && named.flags & ts.SymbolFlags.Alias) named = checker.getAliasedSymbol(named);
    return checker.getSymbolAtLocation(name).declarations.some((member) => named?.declarations?.some((at) => at === member.parent || at === member.parent?.parent));
  });
}

// How a stored use is of this member: the type it names, as this file binds that name,
// declares it or gets it from another type. Nothing when that type does not have it.
function tie(use, member, at) {
  let type = checker.resolveName(use.of, at, ts.SymbolFlags.Type | ts.SymbolFlags.Alias, false);
  if (type && type.flags & ts.SymbolFlags.Alias) type = checker.getAliasedSymbol(type);
  if (!type) return undefined;
  const declared = checker.getDeclaredTypeOfSymbol(type);
  const isMember = (one) => member.declarations.includes(one);
  const has = (declared.isUnion() ? declared.types : [declared])
    .some((one) => checker.getPropertyOfType(one, use.name)?.declarations?.some(isMember));
  if (!has) return undefined;
  return member.declarations.some((one) => ts.findAncestor(one, (node) => type.declarations.includes(node))) ? 'declared' : 'inherited';
}

const count = { filesLoaded: program.getSourceFiles().length, filesListed: fileNames.length, reads: 0, tied: 0, tiedToInherited: 0 };
const imported = { missed: 0, inTests: 0, declaredOnWrittenType: 0, lineAlreadyStored: 0 };
const variables = {};
const storedAs = {};
const tied = {};
const missed = {};
for (const file of program.getSourceFiles()) {
  if (file.isDeclarationFile || !file.fileName.startsWith(path.join(root, scope)) || file.fileName.includes('/node_modules/')) continue;
  const parsed = readModule(file.fileName, file.text);
  // One use is one member on one line, which is what an answer lists.
  const uses = new Map();
  const visit = (node) => {
    if (ts.isPropertyAccessExpression(node) && ts.isIdentifier(node.name)) read(node);
    ts.forEachChild(node, visit);
  };
  const read = ({ name, expression }) => {
    const member = checker.getSymbolAtLocation(name);
    if (!member?.declarations?.some((one) => MEMBERS.has(one.kind) && inRepo(one))) return;
    const from = origin(expression);
    if (from === 'this') return;
    const line = file.getLineAndCharacterOfPosition(name.getStart(file)).line + 1;
    const same = (use) => use.name === name.text && use.line === line;
    const typed = (parsed.memberUses ?? []).filter(same);
    const ties = typed.map((use) => tie(use, member, name));
    const isTied = ties.some(Boolean);
    const isInherited = isTied && !ties.includes('declared');
    const at = uses.get(line)?.find((use) => use.member === member.declarations[0]);
    if (at) {
      if (isTied && !at.isTied) Object.assign(at, { from, isTied, isInherited });
      return;
    }
    let value = expression;
    while (ts.isParenthesizedExpression(value) || ts.isNonNullExpression(value)) value = value.expression;
    const isStored = [...(parsed.members ?? []), ...(parsed.bindingMembers ?? [])].some((use) => same(use)
      && parsed.requests[use.request].bindings?.some((one) => one.local === value.text && one.imported === (use.binding ?? 'default')));
    uses.set(line, [...(uses.get(line) ?? []), { member: member.declarations[0], from, isTied, isInherited, isStored, typed, value, name }]);
  };
  visit(file);
  for (const { from, isTied, isInherited, isStored, typed, value, name } of [...uses.values()].flat()) {
    count.reads += 1;
    const into = isTied ? tied : missed;
    into[from] = (into[from] ?? 0) + 1;
    if (isInherited) count.tiedToInherited += 1;
    if (!isTied && (from === 'variable, type written' || from === 'parameter, type written')) {
      for (const { of } of typed) storedAs[of] = (storedAs[of] ?? 0) + 1;
    }
    if (isTied) count.tied += 1;
    else if (from === 'imported variable, type written') {
      imported.missed += 1;
      if (/\.(test|spec)\.|\/test\//.test(file.fileName)) imported.inTests += 1;
      if (isStored) imported.lineAlreadyStored += 1;
      if (declaredOnWrittenType(value, name)) imported.declaredOnWrittenType += 1;
      variables[value.text] = (variables[value.text] ?? 0) + 1;
    }
  }
}
const mostRead = Object.entries(variables).sort((a, b) => b[1] - a[1]).slice(0, 3);
console.log(JSON.stringify({ typescript: ts.version, ...count, imported, mostRead, missedButStoredAs: storedAs, tiedFrom: tied, missedFrom: missed }, null, 1));
```

</details>
