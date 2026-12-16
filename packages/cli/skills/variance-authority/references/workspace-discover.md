# `discover`

Use it when the answer is where two or more facts about a file meet: *a file
the nav reaches that makes a context with `theme` in its name*, or *the
declaration of `selectBalance` this component can actually reach*. Each operand
is a set of files, read whole with no cap, and the answer is the files in all
of them:

- `--from <path>[,...]`: what each path reaches along the imports; `--to`, what
  reaches each path. Two paths are two sets, crossed, not joined. Every import
  kind is walked, type-only ones included.
- `--to <file#name>`: what rests on one name out of a repo-relative file. The
  walk starts at the files that import that name, as `uses` lists them, through
  every barrel that passes it on, so a file importing another name through the
  same barrel is not reached; past them it walks by file.
- `--imports <module#name>[,...]`: who imports that name from that module, by
  the name the module publishes, so an aliased import still counts. The module
  is the specifier as written, where a package also covers its subpaths and a
  relative specifier only itself, or the repo-relative file it resolved to;
  `module` alone is any import of it. A name out of a repo-relative file is
  answered as `uses` answers it: an import through a barrel that passes the name
  on counts, and so does the barrel, and the header says how many passed it on.
  A name read off a module loaded with `require`, as `uses` lists it, counts too.
- `--declares <regex>`: who declares a matching name, case-insensitive. An
  export of an imported name, with `export … from` or without, is declared where
  it comes from, not in the barrel; `export default function make()` declares
  `make`.
- `--path <regex>`: a pattern over repo-relative paths.
- `--except-from`, `--except-to`, `--except-imports`, `--except-declares`,
  `--except-path`: the same sets, taken out.
- `--text <pattern>`: ripgrep over the files the other sets kept, not the whole
  checkout; a file with no matching line drops out. The sets come from the
  published generation, the text from each file as it is on disk now, so after
  an edit the two can disagree until `variance index` runs.

```bash
variance ask discover --from src/TopNav.tsx --imports react#createContext --declares 'theme|user|account'
variance ask discover --from src/Wallet.tsx --declares '^selectBalance$'
variance ask discover --to src/store/selectors.ts#selectBalance
```

The answer opens with how many files are in all of the sets, then one `- `
line per set with its count. One file is one row, nearest the `--from` or `--to`
paths first. A row that sits some imports from a `--from` or `--to` path starts
with that count, one per path, in the order the `each row:` line names them;
the lines that put the file in a set follow the row, indented as
`  <line>: <text>`; `--path` puts a file in by its name, with no line. A file
two or more imports away from a `--to` path carries one shortest chain of
imports to it, a step that is not a plain import marked — `src/Page.ts →
src/Model.ts (type import) → src/store/selectors.ts` — and for `file#name` the
chain ends at the line that imports the name. The tail every chain shares is
said once, on a `chains end:` line, and each row ends its chain with `→ …`
there. The files the `--to` walk did not reach that import something the scan
could not resolve, since they may reach the path through it, follow on a
trailing `note:` line that names the set they may reach, and says when that set
is one taken out. An error ripgrep reported is a `note:` line too. A Java
or Kotlin `--to` file whose class extends or implements a type another file
declares gets a `note:` line naming that type, the file it is declared in and
how many other files import it, leaving out those that implement it too: a
call through the type may reach the class by dispatch, which no import shows,
and the note ends with the `discover --to` of the type's file, which lists
the files that may reach the class through it. When no file
is in all of them, the answer opens with `No file is in all of them:`, then the
sets and the notes. It shows 50, and the count is always of all of them;
when more remain, the answer ends with how many and the `--offset` that shows
the next page. A source file whose names the scan did not hand over is counted in the
`--imports` and `--declares` headers, since it is unknown rather than a file with no names; a README or a
manifest has none to read.
Over MCP, `docs_discover` supports the same operands, including `declares` and
`imports` of a module or name. Pass `imports` as an array of strings and
`declares` as a pattern; exclusion fields use camelCase, such as `exceptImports`.

## The routes a file reaches

When one of those files belongs to a package that depends on Next.js, an answer
to `--to` ends with the routes it found: every page and route handler among the
files, and every page under a layout among them.

```
3 routes have one of these files as page, handler or layout, 1 of them through a layout only (Next.js, read from imports):
- /api/price — handler app/api/price/route.ts
  no case that kept its page paths has one that fits it; a request a page makes is not recorded
- /blog/about — page app/blog/about/page.tsx
  2 cases have a page path that fits it: e2e/blog.spec.ts > opens about, e2e/blog.spec.ts > shares a post
- /blog/[slug] — page app/blog/[slug]/page.tsx, only through layout app/blog/layout.tsx
  no case that kept its page paths has one that fits it
Visits are read from the recording, where 2 of 5 cases kept their page paths; a path that fits several routes is given to the most specific.
A recording keeps no origin, so the same path in another application or on another site counts too.
An address the server redirects is not recorded.
```

- The route line is read from imports: the file is loaded for that address, and
  whether the page renders what you asked about is not known. *Only through
  layout* means the page itself does not import it; those routes are listed last.
- The line under it is read from the recording: the cases with a page path that
  the route serves. `/blog/about` fits `/blog/[slug]` too and is given to
  the fixed route, as Next.js serves it. Three cases are named and the rest
  counted. A case whose recorded id says more than its file and name, such as the
  project it ran in, has the id in brackets.
- *No recorded case has a page path that fits it* is said only where every case kept its page
  paths and every recording was read. Otherwise the line names the cases it
  speaks for, *no case that kept its page paths* or *no case read here*, and
  counts the recordings that were not read. With no recording, or one whose cases
  kept no paths, one line says the visits are not known. Playwright keeps them; a
  unit test visits no page.
- A route without a path is not proof that no case opened it. A recording keeps
  the pages a browser opened, so a case that goes to `/` and is redirected to
  `/home` by the server has `/home` alone.
- A path is all that is compared. A test that signs in to another application at
  `/login` is listed under this one's `/login` too.
- A page in a parallel slot has an address of its own and competes with the other
  pages for it: `app/@modal/login/page.tsx` has `/login`, and `/[slug]` does not.
  Every page at one address is listed with the cases, and so is a catch-all page
  that Next.js shows there in a slot no other page fills. A page that intercepts
  an address is listed beside the page that has it. The recording does not say
  which of them was shown.
- `N visited paths fit no route read here` counts addresses the files do not
  spell, such as those under a `basePath` or a locale prefix, those a rewrite
  makes, or those of another application. Such a path can also fit a dynamic
  route: `/en/about` fits `/[...rest]`, and is listed there instead. So can the
  path of a file that does not read as a route, such as `page.mdx` or
  `sitemap.ts`.
- A suite the config declares and that has no recording yet is not named.
- `Not read as routes` names the files whose folders the convention's rules here
  do not cover, such as `app/v/[a]-[b]/page.tsx`. Their addresses are not known.
- The routes are those of all the files, not only of the page shown. `--limit`
  cuts both lists, and a later `--offset` page leaves the routes out.
- A file Next.js loads that is no page, handler or layout names no route, such as
  `loading`, `error`, `template`, `not-found`, `_document`, `sitemap`,
  `middleware` or the `default` of a slot. The `pageExtensions` setting is not
  read: pages are the files ending in `.js`, `.jsx`, `.ts` or `.tsx`. Routes of
  other routers are named by [`orient --roles`](orient.md#orient---roles-folder) only.

[`variance select`](test-selection.md) reads neither list: a visit chooses no test.
