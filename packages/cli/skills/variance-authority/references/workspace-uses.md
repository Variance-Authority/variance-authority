# `uses`

`symbol` answers what a name is *supposed* to be: the signature and the comment
somebody wrote above it. `uses` answers how it is *actually* written here, from
the imports and the calls in the files that hold them, which a stale doc comment
cannot change. Ask it whenever you are
about to write a call and the signature alone leaves a choice open. Read the
stories first: a story is somebody's worked example of the call. A section with
no members is left out rather than shown empty.

Before the places, an answer about a component or a function of a JavaScript or
TypeScript file says which props or arguments the source files that import it
write, the most written first:

```
How the 3 source files that import it and call or render it write it:
  spacing 3: "bleed" 2
  title 3
  back 2: .href 2
  sticky 1
  1 spreads into it, so more may be set there.
```

A number is how many files write the prop, and a file counts once however often
it writes it. After the colon are the literal values, and the keys of an object
written in place, that two or more files share. A function's arguments are
counted by position: `2nd argument 2: .replace 2`. The counts say what is common
here, not what is required: the signature says that.

What is written between a component's tags counts as `children`.

Not counted: a call in a story, in a test or in the file that declares the name;
a call through a variable the name was copied to, through `.call` or `.bind`, or
through a function it is handed to, as `createElement(Header, …)` and
`lazy(…)` are; `super(…)` in a class that extends it; a tagged template; a key
an object in place computes or spreads; and a value that is not written in place,
as `title={text}` counts `title` and no value. The lines count the files left out
because they changed since the index or do not parse, and where that is every
file, they say that how the name is written is not known.
A name no source file calls or renders has no such lines.

A published name that nothing imports is a different answer, not an empty list:

```
`PagesOptions` [interface] is published and nothing in this workspace imports it; a namespace imported by name that goes somewhere whole and, outside Rust, a call through a qualified path are not counted. docs_symbol has its signature and what is written above it.
```

When such a name is a Java or Kotlin class, each type it extends or implements
that another file imports follows on its own line, since a call through that
type may reach the class by dispatch, which no import shows. The count leaves
out the files that implement the type too:

```
`PortImpl` names `Port` as its supertype, declared at app/src/main/java/com/acme/app/Port.java:3, which 1 other file imports: a call through `Port` may reach `PortImpl` by dispatch, which no import shows. `variance ask uses --name Port` lists those.
```

The supertype is the one the class's own file resolves its name to, through an
import, a wildcard import or its own package; a name written with its package, and a type outside
the workspace, add no line.

A Rust item that `#[napi]` or `#[wasm_bindgen]` exports to JavaScript is called
through the built addon or module, which no import shows. The answer gives the
name JavaScript reads it by. For a napi function it lists the lines of the function's
own package that use that name, after the Rust uses and apart from them:

```
`orient_packages` [function] is exported, without being published, at packages/sense/native/src/package_graph.rs:96, and no Rust file in this workspace imports it; a namespace imported by name that goes somewhere whole and, outside Rust, a call through a qualified path are not counted.
`orient_packages` is exported to JavaScript through napi as `orientPackages`.

JavaScript uses in @variance-authority/sense, matched by the name `orientPackages`, which `NativeScanner` declares at packages/sense/src/native.ts:359:

packages/sense/src/orient.ts:55 — passed as a string
packages/sense/src/source-index-writers.integration.test.ts:105 — read
```

The name has to be declared by an interface or a type of the package, as the
type of the addon may be. A line is listed, with how it uses the name, when it

- reads it off a value, `addon.orientPackages` or `addon['orientPackages']`;
- destructures it where the source writes the type that declares it,
  `({ orientPackages }: NativeScanner) => …`;
- passes it as a string, `entry('orientPackages')`.

Where the source writes no type, the line is matched by name alone. When
several types of the package declare the name, the heading counts them and the
uses of all of them are listed. Check a line before you change it.

Not listed, because it is another thing's: a function that only shares the
name, and a read the index ties to a class, to a type of another package or to
a module that exports the name. Not listed either: a write,
`addon.orientPackages = fake`; a test's title; a string that is no argument
itself, as one in an array or a conditional is; and a destructure with no
written type, `const { orientPackages } = addon`.

A named import of the addon's function, `import { orientPackages } from
'./index.js'`, is not seen, and neither is an `index.d.ts` that declares
functions and no interface. That is the layout napi-rs generates, so there the
answer says that no JavaScript caller was found although there are some. Search
for the JavaScript name instead:
`variance ask grep --query orientPackages --from <package folder>`.

A file that changed since the index is named in place of its lines, with the
command that indexes it again.

Where the package has no such type or no such line, the answer says that no
JavaScript caller was found. That does not prove the item has none: a caller
may be in another package, or use the name in a way not listed above.

When another declaration of the name is answered first, the Rust item is one
line, which leaves its JavaScript callers uncounted. `--file` with the Rust file
lists them.

For a `#[wasm_bindgen]` item, a napi struct or enum, a napi function inside a
namespace, and one that no named `package.json` holds, the answer says instead
that its JavaScript callers are not counted. `--consumer` reads the imports of one
file and lists none of these lines.

The name is the one `js_name` writes, or the one the macro gives without it, and
may be only a type there, as the one `#[napi(object)]` gives a struct is. An
attribute inside `cfg_attr` adds no line, and neither does an exported `const`,
`type` or `mod`, or a method of an exported `impl`.

The imports inside the package that declares the name are counted and listed
apart from the ones from other packages, under `Source, inside <package>:` and
`Source, from other packages:`, and the same for tests and stories; the first
line says how many are on each side:

```
`greet` [function] is imported in 2 places: 1 from another package and 1 inside @acme/lib.
```

A site ends with the lines its file uses what the import binds on, read from
the source index:

```
apps/app/src/hello.ts:1 — @acme/app; used on line 2
```

A use line in source that no recorded case ran is named after them:

```
apps/app/src/hello.ts:1 — @acme/app; used on lines 3, 7; no case ran line 7
```

A line with no mark ran, in a case or as its file loaded; or it holds nothing the
recorder counts, such as a constant or any line that is not JavaScript or TypeScript; or the answer closes with
the reason: no recording holds its file, the line was written since its file was recorded, or
the record does not say which code it is, as after a rename. The mark is what
`variance covering --file apps/app/src/hello.ts --line 7` answers for that line,
over every suite `variance.config.json` declares. It does not prove the use is
dead: a case may be missing. Where a case that could have reached the line stopped
first, the row says instead that the line is a hole, and finishing that case
settles it. Where the recording keeps no end for such a case, the row says only
that no case ran the line. Under `--consumer`, and under the file that declares
the name, the mark is a sentence below the lines. The rows of a member's uses and
of the JavaScript uses of a Rust export end with the same mark.

An answer closes with what it could not look up. `No recording was read, so no
line is marked as unrun.` means that a row with no mark carries nothing about
which cases ran it. `Not every use line was looked up:` gives the reason, such as
a line written since its file was recorded, or a file edited since `variance index`. `Not every recording was read:` names the
suite whose recording is missing or does not read: a case there may have run a
marked line. Lines in tests and stories, and lines of a file that imports the name
with `import type`, are never marked. A type imported without the word `type` is
looked up like a value, so a line that only names it as a type can be marked.

In a Rust file these lines are found by scope. The name a `use` binds, its
alias or the last segment of its path, is listed in a function body, a
closure, a macro argument and a type, and in an inline module that imports it
with its own `use` or with `use super::*`. A bare pattern lists it when the
name starts upper case, as a `const`, a unit struct and a variant are written;
a lower-case one binds a local. A parameter or a local of the same name is
another name and is not listed. Inside a macro's arguments a closure
parameter, a `let` and a struct literal's key are not told from a use, so the
name there is listed. A macro call at the file's top level whose arguments
are items, as `self_cell!( … struct Opened … )` is, is read as those items: the
file declares them, the name an item declares is no use of it, and a name in
its fields or its value is. Lines are kept by name, so when one of the file's items
and a `use`, or `use`s in two scopes, bind one name, each of them lists the
lines of all of them rather than miss its own.

Four uses are not read: a name formatted in a string, `"{name}"`; an
attribute, so a name used only as `#[napi]` or in a `derive` list; a name a
glob, `use m::*`, brings in; and a name, the file's own or one it imports,
reached by `use super::*` from a module two levels in. A site with no line, or
`--consumer` saying `Import on line <n> has no indexed local use.`, is
therefore no proof the name is unused:
`variance ask grep --query <name> --from <file>` lists every line of that file
whose text names it, as [grep](workspace-grep.md) describes.

To see how one importer uses the binding, pass its exact workspace path:
`variance ask uses --name greet --consumer apps/app/src/hello.ts`. Add
`--file packages/lib/src/greet.ts` to choose among declarations named
`greet`. The answer quotes numbered lines from the consumer when its text
matches the index. It follows local aliases and labels possible namespace
uses. Beside the lines that name the binding are the lines that use one of
its members through a value written as it, as below, and in a class that
`extends` or `implements` it each method that overrides one of its members.
The same lines are the ones `used on line …` names in the importer's row. Use the
language service when the next reference depends on a type.

A name kept to its package or its file, such as a Java class without `public`
or a TypeScript function its file does not export, has no import to follow:
`--consumer` reads the lines of that file that name it, the declaring file
included, and a file that cannot name it is told which files can.

A site from another package names its package after the line. Under `Source,
inside <package>:` the heading already names it, so the row leaves it off:

```
src/shapes/use.ts:6; used on line 9
```

Under `Used in <file> — <package>, which declares it:` the heading names the
file and its package, so each row is the line alone, indented:

```
Used in src/shapes/area.ts — @acme/shapes, which declares it:

  14
```

An exported name that no source file imports may still be live: its own file
may put it in a registry, and the code that reads the registry imports nothing.
So for an export of a JavaScript or TypeScript file that no source file imports
by name, or that only tests and stories import, a sentence under that list names
the lines that hand it on:

```
Line 14 hands `areaOf` on as a value; calls made through that value are not counted.
```

A line hands a name on when it passes it as an argument, assigns it to a
property, or puts it in an array or an object; a class field and a JSX attribute
count as properties. A call, a tag `<Name />`, a comparison, `typeof`, a spread
and an export do not. A name copied to a variable, used as a default, returned,
placed between JSX tags or chosen by `?:`, `??`, `&&` or `||` is not followed, so an answer
without the sentence does not prove the name unused.
Nothing is said of an enum or of a constant written as a number, a string or
another primitive. To find who calls the value, search for the registry's key
with `variance ask grep`.

The lines are read from the file when you ask, so an index made by an earlier
version gives them too. When the file changed since the index, the answer says
so in place of the sentence.

The imports within the name's own package come from the source index: every
import that resolved to the file declaring it, or to a file that passes it on
with `export … from`, which is followed under the name it exports and is not
listed itself, in another package as well. `export type … from` passes a name
on the same way, and every import that comes through it is marked `(type only)`.
A file that does `import a from 'm'; export default a` passes `a` on too, and is
listed itself as well, since it imports it.
A name an entry publishes under another name than its declaration is read from
that entry. An import of a renamed re-export ends `(as <name>)`. A Rust path
written in a type or an expression, such as `crate::order::code_unit(…)`, is
listed as a `use` is. The index keeps one request per Rust path in the file.
Use rust-analyzer’s find-references when you need every occurrence of a repeated
qualified path. A name read off a module loaded with `require` and a
constant specifier is listed on the line that reads it, as off an awaited
`import()`: destructured, renamed or not, read in place, `require('./m').name`,
or read off the variable the module is held in, `const m = require('./m')` and
then `m.name`, at the top level or in a function. A `require` whose module goes
on whole, held, `m()` or `hand(m)`, or in place, `hand(require('./m'))` or
`module.exports = require('./m')`, is listed as passing the module on whole.
Not read, and not named where the answer says what is not counted: a `require`
of a computed specifier, and another object's, such as `loader.require('./m')`.
A variable the file writes again, `let m = await import('./m')` or
`let m = require('./m')`, holds at each read the modules the writes that may
reach it loaded. A write in a branch, on the right of `&&` or `??=`, or inside
a loop, a `switch`, a label or a `try` adds its module beside the one held
before. One inside a function stays held from there on, and a read inside a
function or `typeof m.name` sees every module the variable was given above it.
A write of anything else on every path, `m = stub()`, leaves none held, so
`m.name` after it is no use. A write below a read does not reach it, round a
loop or from a function that runs later.
A package that passes a module on as `export * as ns`,
or as `export { ns }` after `import * as ns`, passes each of its names as a
member of `ns`: `import { ns } from 'pkg'` and
then `ns.name`, or `const { name } = ns`, is listed on the line that reads it,
ending `(namespace, line <n>)` with the line of the import. A namespace inside
a namespace, `lib.ns.name`, one destructured off it, `const { ns } = lib` or
`const { ns: { name } } = lib`, and a namespace passed on as `default` are
followed the same way, and a name destructured off a namespace is that name,
not a declaration of its own. An entry that publishes the name only inside such a namespace
publishes it as `ns.name`, and the first line says `published as \`ns.name\` by
<package>`. A namespace handed to a function the same file declares is followed
into it. One that goes somewhere else whole, such as
`[ns]`, and outside Rust a call through a qualified path, are not listed, and
the answer ends by saying so. With `--package` naming one subpath specifier, an import through
another specifier of the same package is left to that one. When the source
index is missing or does not read, the imports from other packages by their
published path are still listed, and the answer says why the rest are not.

A name a file exports and no entry publishes is answered from the source index
alone, the same way. The first line names, in brackets, the kind of the
declaration it binds, and where it is exported:

```
`roundTax` [const] is imported in 1 place, inside @acme/lib, and no entry publishes it; it is exported at packages/lib/src/internal/math.ts:5.
```

When the one file that exports it only passes it on, the line goes on to the
declaration:

```
`levy` is imported in 2 places, all inside @acme/kit, and no entry publishes it; it is exported at packages/kit/src/money/rates.ts:1, which passes on `taxOf`, declared at packages/kit/src/money/tax.ts:1.
```

A file that only binds the name, by destructuring it out of a value or with
`const x = require('m')`, and does not export it declares no other thing: the
answer lists it as `bound, not declared, at <path>:<line>`, then the lines of
that file that use it, and when no file declares the name it says so first.

Each file that declares a name declares another thing, so `uses` keeps every
one of them apart. It answers in full the declaration most places import,
among those an entry publishes when any is, and the lines under the
headline name every other declaration by file and line, so the count the
headline gives is read as one declaration's. Each other declaration a file
exports is that one line, with how many places import it; each file that keeps
the name to itself is still answered after the imports. `--file <path>`, the
file one of them is declared in, answers for that declaration alone; a file
that only passes the name on with `export … from` answers for the declaration
it reaches. The answer ends by saying so when it covers more than one:

```
It is declared 2 more times, each another thing:
  packages/second/src/index.ts:1, published by @acme/second, imported nowhere
  packages/lib/src/other.ts:1, exported without being published, imported in 1 place

`file`, the file one of them is declared in, answers for that declaration alone.
```

A declaration is the file that declares it and the name that file exports it
under, so two packages that each publish `withTestSelection` are two answers,
each with its own entry points and count. One binding a file exports under
several names, `export default greet` beside `export { greet }`, is one
declaration, named by the name it binds. `default` is a slot every module has,
not a name: `export default function Badge` is `Badge`, and an anonymous
`export default function ()` is named by the local name of the import nearest
its file, the one sharing the most leading path segments, then by path and
line, else by the nearest re-export that names it. Every local name an import
gives an anonymous default answers it; the nearest one heads the answer. Asked
by `default`, `symbol` and `uses` answer only the defaults nothing names.

A `--file` that declares nothing by the name is answered with the files that do,
or, when none does, with the files that bind it.

`--limit <n>` sets how many rows of each list are shown, 12 when not said:
each kind of site, the lines of the declaring file, the member declarations
and the uses of each member.
Every site is still counted, and the rest are said:

```
… 3 more not shown; a higher `--limit` shows them.
```

A method or property of an interface, a type literal or a class is never
imported: code reaches it through a value, `props.size`. `uses` lists where
each member by that name is declared, each line ending with the container it is
on, then, under each declaration on a named container, the lines that use it.
For a name no export has, that is the whole answer:

```
`size` is no exported name; it is a member, declared in 2 places:
Path order; `from` sorts nearest first.

Member declarations:

src/shapes/props.ts:2 — Props
src/shapes/props.ts:7 — Other

`Props.size`, declared at src/shapes/props.ts:2, is used in 3 places:

src/shapes/fit.ts:2 — @acme/shop, read
src/shapes/use.ts:6 — @acme/shop, write
src/shapes/use.ts:8 — @acme/shop, destructure

No line uses `size` through a value whose type is written as `Other` at src/shapes/props.ts:7.

An implementation of `size` that takes its type from where it goes — an argument, a property, a returned value — writes no type on its line and is not listed: TypeScript's language service's go-to-implementation on the declaration you mean names it.
A use is listed here only where the value's type is written, on its line or on the value's declaration. A use through an inferred value, a generic, a subtype by `extends`, a JSX attribute, a utility type or an inline type literal is not: which type a value has is a type checker's answer, and none runs here.
Ask TypeScript for those: its language service's find-references on the declaration you mean, each listed above with its file and line (`package` narrows the declarations to one package).
```

The three lines close the members of every member answer, whatever they list. With one
declaration, the first and third lines name it, such as `` `Props.size` at
src/shapes/props.ts:2 ``. The first and third lines name TypeScript's
language service for a declaration in JavaScript or TypeScript, the declaration's own
language server for one in another language, and each declaration's own type
checker when they are written in more than one. An answer with no member
prints none. Members are read from JavaScript and TypeScript files and Java top-level and member types only, so a
member of a Python, Rust, Kotlin or Swift file or of a Java local or anonymous class is in no
member answer. The lines that use a member are read in JavaScript, TypeScript
and Java files alike, for every member of a named container. An importer in
another language, such as a Kotlin file that imports a Java type, is named as
unread on a line before the three, and its member is not called unused.

When the source index holds files of those languages, a last line names them
and sends you to their language server, as under `symbol`.

A use is a line that reads the member (`props.size`, `props['size']`,
`props?.size`, a call `props.size()`), writes it (`props.size = 1`, `+=`, `++`, a key of an object
literal written as the type), or destructures it (`({ size }: Props) =>`,
`const { size } = props`). It is tied to a declaration only where the line
writes the value's type: a parameter's or a variable's annotation, alone or
with `| undefined`, or an `as`, a `satisfies` or a `<Props>` cast. That name is
followed through the import that binds it, renamed or passed on by `export *`
or `export { … } from`, to the file that declares it, so `Props.size` and
`Other.size` are listed apart and a same-named type of another file is neither.
A binding that shadows an annotated one is no use, and neither is a type
parameter or a type declared inside a function, a block, a class or a namespace that
shares the name. A member of a class that
writes `implements Props` is listed under `Props.size` as an `implement`; a
static member is not, since `implements` types the instance.

In a Java file the same holds with Java's spelling. A use is a call, a method
reference `ledger::post` or a field read through a value whose type the file writes as the plain name: a field, a
parameter, a local, a `catch`, a `for` or a resource variable, `this.field`, a
cast `(Ledger) x` or `new Ledger()`; a field assigned or incremented is a
write. A call or a field through the type's own name, `Presence.fail()`, is a
static use. A local or a parameter shadows a field from its declaration on. A
class that `extends` or `implements` the type, or an anonymous class created as
it, lists each of its methods that is neither `static` nor `private` as an
`implement` of the member it names. Under `--consumer`, such a method is
listed only when the declaration asked about declares a member of that name
itself, under the name it is declared with, whatever name an export gives
it: one it inherits is not listed. A method is matched by its name alone, so an
overload whose parameters match no member is listed too. A type the file
names by its package with no import, `new com.example.util.Counter()`, makes
the file its importer, and only the first line that names it is listed; a
member reached through that name is not read. A type the body names through
a package imported on demand, `import p.*;`, makes the file its importer as an
import of it by name would; a file that names no type of `p` imports none, and
a name both the file's own package and `p` hold is listed for both, though Java
takes its own package's. A type declared in another,
`Limits.Paged`, is answered with the files that import it by its own name,
`import p.Limits.Paged;`, and the lines there that use it, with each file that
imports through it, `import static p.Limits.Paged.MAX;` or
`import p.Limits.Paged.Deep;`, on its import line, then with each line
that writes it through a type it is nested in, at any depth, as a read:
`Limits.Paged` or `new Limits.Paged()` through `import p.Limits;`, and a type
nested two deep, `Outer.Middle.Inner`, through `import p.Outer;` or the file's
own package, and `Middle.Inner` through `import p.Outer.Middle;`. A name
written from its package, `p.Limits.Paged`, is not listed for it, since no import
binds its first part. A value declared
`var` or as an array or as a dotted type name, a generic's type argument, and,
inside the class or method that declares it, a nested type or a type parameter
are not read.

What a type checker infers is not read: a value returned by a call, a generic
or a mapped type, a value narrowed or copied without an annotation, and a type
named through a namespace (`ns.Props`). Nor is what the line does not write as
a value of the type: a JSX attribute (`<Box size={2} />`), an object literal
passed to an annotated parameter or property, which implements the member with
no type on its line, as `{ deps: { readJourney } }` does, `this.size`, a field inherited through
`extends` or `&`, and a type imported by another name than its declaration's,
as a default export or one renamed where it is declared. Those are TypeScript's:
its find-references on the declaration `uses` prints lists them, proven against
that one type. `variance ask grep --query '\bsize\b' --to src/shapes/props.ts`
finds the name as text in the files that import the declaration, at any depth,
with comments, strings and same-named members of other types among them. A name
that an export has as well, such as a wrapper function named like the member,
lists the wrapper's imports first, then
`` `prepareJourneys` is a member too, declared in 2 places: `` and the
declarations with their uses.

**`uses --from` sorts; `search --from` narrows.** On `uses`, `--from` is the
file you are editing, and every site still comes back, ordered by the leading
path segments it shares with that file. On `search`, `--from` is a start point,
and names outside it are removed. Neither is a distance; hop counts belong to
[test selection](test-selection.md).
