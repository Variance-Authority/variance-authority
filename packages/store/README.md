<p align="center"><img src="https://variance-authority.dev/mark.svg" alt="Variance Authority mark" width="72"></p>

# @variance-authority/store

> Variance Authority baselines on a filesystem, in a plain directory or through git-LFS.

Part of [Variance Authority](https://variance-authority.dev).
Point your coding agent at [`llms.txt`](https://variance-authority.dev/llms.txt).

This package is where those approved images sit. It gives you two backends —
a plain directory, and a directory whose images are tracked by git-LFS — plus
the reader that answers *why is this baseline what it is* out of your git
history. Take it when a comparison needs baselines on a disk you control:
one runner's own directory, or a repository a team checks out.

Throughout, a **subject** is one named UI state you asked for and can ask for
again — a story, a route, a component in a particular state. A stored baseline
for one subject is two files: the image, kept as a lossless WebP, and a JSON
**sidecar** written beside it recording how that image was painted.

## Requirements

- **Node 22 or newer.**
- **ESM only.** Every `@variance-authority/*` package ships `"type": "module"` and no CommonJS build, so `require()` will not load it.
- The `lfs` and `changelog` entrypoints, and `createGitLineCell` and `gitDescends` in `./share`, run `git`, which has to be on `PATH`. `./durable` and `createDirectoryLineCell` need nothing but a writable directory.

```bash
npm install --save-dev @variance-authority/store
```

## Write a baseline and read it back

Complete and runnable as written — save it as `baselines.mjs` and run
`node baselines.mjs`. The PNG below is a real one-pixel image, so nothing has to
be rendered first. `keptRaster` encodes it as the lossless WebP a store keeps,
and `put` writes that.

```js
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createDurableStore } from '@variance-authority/store/durable';
import { keptRaster } from '@variance-authority/store/keep';

const root = await mkdtemp(join(tmpdir(), 'baselines-'));
const store = createDurableStore(root);

// The sidecar records the painter. A comparison can report which inputs
// differ between the stored image and the new one.
const identity = {
  renderer: 'playwright-chromium',
  engine: 'chromium@131.0.0',
  platform: 'darwin/arm64',
  deviceScaleFactor: 2,
  fonts: ['Inter/400/normal/abc'],
};

// `label` distinguishes several images of one subject — a viewport, a state.
const key = { subject: 'components/Button/primary', label: 'wide' };

await store.put(key, await keptRaster({
  // A hash of the rendered document, computed by whatever produced the image.
  // The store keeps it and hands it back; it never computes one itself.
  documentDigest: 'v1:9f2a41c7d0b85e36a14c7e2f8b06d735',
  identity,
  width: 1,
  height: 1,
  bytes:
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  missingFonts: [],
}));

// The lookup that needs no image: does a baseline exist, and may this machine
// compare against it?
console.log(JSON.stringify(await store.describe(key, identity), null, 2));

// The same lookup from a Linux runner.
console.log(JSON.stringify(await store.describe(key, { ...identity, platform: 'linux/x64' }), null, 2));

console.log(root);
```

### What you get

Two files under the root, at a path you can read back to the subject, its label
and the engine that painted it:

```
<root>/components/Button/primary__wide-chromium.webp
<root>/components/Button/primary__wide-chromium.json
```

The path comes from a template, `{title}/{name}-{engine}` unless you pass
`path` to `createDurableStore`. `{title}` is the subject id up to its last `/`,
or a story's title; `{name}` is the rest, or a story's name. `{file}` and
`{dir}` place the baseline beside the file that declares its subject,
so `{dir}/__baselines__/{file}/{name}-{engine}` keeps
`src/ui/__baselines__/Button.stories.tsx/Primary-chromium.webp` next to the
story. Two subjects that would share a path are refused before anything is
written, and the refusal names both.

The sidecar, verbatim:

```json
{
  "documentDigest": "v1:9f2a41c7d0b85e36a14c7e2f8b06d735",
  "identity": {
    "renderer": "playwright-chromium",
    "engine": "chromium@131.0.0",
    "platform": "darwin/arm64",
    "deviceScaleFactor": 2,
    "fonts": ["Inter/400/normal/abc"]
  },
  "width": 1,
  "height": 1,
  "missingFonts": [],
  "image": "webp"
}
```

The identity is written out in readable form, so you can attribute a baseline to
the machine that produced it and decide whether to keep it.

The first `describe` — the machine that wrote it:

```json
{
  "documentDigest": "v1:9f2a41c7d0b85e36a14c7e2f8b06d735",
  "comparable": true,
  "storedUnder": {
    "renderer": "playwright-chromium",
    "engine": "chromium@131.0.0",
    "platform": "darwin/arm64",
    "deviceScaleFactor": 2,
    "fonts": ["Inter/400/normal/abc"]
  },
  "pictured": true,
  "missingFonts": []
}
```

The second — the Linux runner, which reads the same file and finds it painted on
another platform:

```json
{
  "documentDigest": "v1:9f2a41c7d0b85e36a14c7e2f8b06d735",
  "comparable": false,
  "storedUnder": {
    "renderer": "playwright-chromium",
    "engine": "chromium@131.0.0",
    "platform": "darwin/arm64",
    "deviceScaleFactor": 2,
    "fonts": ["Inter/400/normal/abc"]
  },
  "pictured": true,
  "missingFonts": []
}
```

`comparable: false` with a filled-in `storedUnder` is the whole difference
between "we have never seen this subject" and "we have seen it, on a machine you
are not". A wrong-machine run comes back as one printable line naming the
platform that *was* found, rather than a suite-wide failure with no stated
cause.

`describe` reads a few hundred bytes of text and stats the image. `find` is the
same lookup with the image, base64-encoded, attached.

## Approve a change

Nothing in this package promotes a baseline. The CLI does, against whichever
store your configuration names:

```bash
npm install --save-dev @variance-authority/cli
```

```bash
variance accept  [--config <path>] <subject>... | --all [--include-changed] | --shape <fingerprint>[,...] [--by <name>] [--message-file <path> [--message <text>]]
```

Use a [reviewed CLI report](https://variance-authority.dev/start#run-the-first-review-loop)
and name the ids you checked. `--all` takes the new subjects, and with
`--include-changed` the changed and ignored ones too. A shape selects complete matching differences. Either selection can still leave
refused subjects.

For a [commit message](https://variance-authority.dev/docs/changelog#in-a-repository-the-commit-message)
use a report with a run id and a fresh message path. Check the accepted
ids, that the command actually wrote the file, and the staged baseline
changes before committing.

Point the CLI at one of these backends in `variance.config.json`:

```json
{
  "baselines": {
    "kind": "directory",
    "root": ".variance/baselines",
    "path": "{title}/{name}-{engine}",
    "records": ".variance/records"
  }
}
```

`"kind": "lfs"` takes the same keys plus `pattern`. There is no default: the
choice of where baselines live is yours to state.

## Choose a backend

| entrypoint | requires | gives you, and when you want it |
|---|---|---|
| `./durable` | a writable directory | baselines in a plain directory. The single-machine and self-hosted-runner case: nothing shares them. |
| `./lfs` | a writable directory and `git` | the same layout, with the images tracked by git-LFS so a team gets them on checkout. Take it when baselines must travel with the branch. |
| `./changelog` | `git` and a repository | reading back why a baseline is what it is. Take it when you are building a history view rather than running a comparison; nothing in the render path imports it. |
| `./share` | a writable directory, or `git` and a remote CI can push to and your clone can fetch | the latest of what a run derived on each mainline and each branch — a run report, one record per suite — and the images those name. Not baselines. `createDirectoryLineCell` keeps lines in a directory, and `createGitLineCell` keeps them as refs in the repository that hosts your code. An HTTP endpoint or a bucket needs nothing from this package: `httpLineCell` is in `@variance-authority/core/share`. See the last section. |

Both store backends implement one contract, `RasterStore`, which is defined in
`@variance-authority/raster` and installed with this package:

| member | signature | answers |
|---|---|---|
| `find` | `(key, identity) => Promise<Found \| null>` | the baseline for `{ subject, label?, file?, title?, name? }`, looked up under any identity that has ever written one; `null` only when none has. `Found` has the `raster`, whether it is `comparable` (written by the identity asking), `storedUnder` (the identity that actually wrote it), and `relocated` when the baseline sits where an older layout put it and accepting moves it. |
| `describe` | `(key, identity) => Promise<Described \| null>` | the same lookup without the image: `documentDigest`, `comparable`, `storedUnder`, `pictured`, `missingFonts`, and optional accessibility, component and finding data when the sidecar includes it. Cheap enough to run for every subject before deciding which ones need the image at all. |
| `put` | `(key, raster) => Promise<void>` | writes a baseline. |
| `renderCache` | `{ get(documentDigest, identity), put(raster) }` | images this machine has already painted, keyed by document digest and identity, so an unchanged document is not re-rendered. A lookup or write here never throws; a miss and a failure both mean "render it". |
| `unplanned?` | `(keys, identity) => Promise<readonly string[]>` | paths written for this engine that none of these keys renders — the baselines left behind when a subject leaves the suite or the template changes. Paths an operator can find on disk, not keys. One root serving two suites reports each suite's subjects to the other. |
| `expect?` | `(keys) => void` | names the subjects about to be asked about. Both backends here throw when two of them render one path, naming both, before anything is read or written. |
| `retention` | `'durable' \| 'ephemeral'` | both backends here are `'durable'`. |

## Where the files go

```
<root>/<path>.webp
<root>/<path>.json
```

The image is encoded once, on the accept, by `keptRaster` from
`@variance-authority/store/keep`, before `put`: sharp writes a lossless WebP and
decodes it back to check that every pixel survived, the alpha of a fully
transparent one and all four channels of every other. The colour under a fully
transparent pixel is not kept; no comparison sees it. `put` only checks that it
was handed a lossless WebP and refuses anything else, so a remote store
receives the WebP and runs no codec, and a comparison only ever decodes. A read
checks the image's header against the sidecar and refuses a mismatch as
damage. The sidecar's `image` field names the kept
format, so a lookup reads the one file it names. A baseline kept as a `.png` before stays readable
— its sidecar has no `image` field — until its next accept replaces it with the
WebP. A WebP holds at most 16,383 pixels on a side, so `keptRaster` refuses a
taller or wider image and nothing is written.

`<path>` is the `path` template rendered for the key and the engine family. The
template's tokens:

| token | is |
|---|---|
| `{title}` | the key's `title` — a story's title, a test's `describe` titles — or the subject id up to its last `/`. Its `/` are directories. |
| `{name}` | the key's `name` — a story's name, a test's own title — or the subject id after its last `/`. A label is spelled `__label` after it. |
| `{id}` | the whole subject id in one file name. |
| `{file}` | the name of the file that declares the subject. |
| `{dir}` | that file's directory, as directories. |
| `{engine}` | the engine family: `chromium`, `firefox`, `webkit`. |
| `{project}` | the key's `project` — a Playwright project's `name`. |

`{title}`, `{name}`, `{id}`, `{project}` and `{engine}` are written with letters, digits,
`.`, `_` and `-`; anything else becomes `-`. `{file}` and `{dir}` are the
declaring file's path as it is, and one that is absolute or holds a `..` is
refused rather than cleaned. A template must name `{name}` or `{id}`, may not end in a run of
directories, and may not leave `root`. `{file}` and `{dir}` need a key that
names its file, and `{project}` one that names its project; a subject without
one is refused with its id.

The path names the engine and nothing finer. The rest of the identity —
platform, device scale factor, fonts — is in the `.json` beside the image, and a
machine that differs on any of it reads the baseline as `comparable: false`
rather than another machine's directory as its own. Two machines painting one
engine therefore share one file, the last to accept writes it, and only that
one compares against it.

Two keys that render one path, ignoring case because a macOS or Windows checkout
does, are refused with both subjects named. Nothing is renumbered. The `.json`
names the key it was written for (`placedFor`: subject, label, project), so a
store that never saw the other key — another shard, another Playwright worker,
a later run — refuses on reading or writing that path too, and names the token
that would tell them apart: `{project}` when only the projects differ.

A root written by an earlier release keeps each machine's images in a
directory named for a hash of its identity. Those are still read: a lookup
falls back to them, reports `relocated` with the old and new paths, and `put` from this machine's own identity or line
writes the new path and removes the old pair, so the commit shows a rename.

`createDurableStore(root, options)` takes five options, and `createLfsStore`
passes the first four through:

| option | default | what it decides |
|---|---|---|
| `path` | `{title}/{name}-{engine}` | where each baseline goes under `root`, as described above. `{dir}/__baselines__/{file}/{name}-{engine}` with `root` at the repository puts each image beside the code it depicts, so baselines arrive with the checkout. A renamed file, or a changed template, leaves the old baseline where it was: the subject reads `new` and the old pair is reported as unplanned. |
| `projects` | none | the Playwright projects the config runs, for a template with `{project}`. A record accepted for a project not in the list is a renamed project's, and the first key that renders its path takes it over; a project still in the list keeps its path and the run stops. Unset, every record is held to the project that accepted it. |
| `cacheRoot` | `root` | where the render cache goes; a durable store doubles as one, so entries are written under `root` unless this points elsewhere. |
| `recordRoot` | `root` | where the `.json` sidecars go. A sidecar changes whenever the document does — a class name, a build id, a font that resolved elsewhere — so sidecars beside their images put a tracked diff on every edit, including the edits that moved no pixel. Point this at an ignored directory or a CI cache and `root` ends up with images and nothing else. |
| `readImage` | `readFile` | how `find` reads a baseline's image, given its path. An `ENOENT` means no image; anything else it throws reaches the caller. `describe` and the render cache never call it. The LFS store passes one that fetches a pointer's image first. |

Splitting the roots moves the sidecar's directory; it does not make the sidecar
optional. Both halves are still written and both are still read, so one half
without the other stops the run — the refusal names the file in the root it was
looked for in.

No template checks that the root is committed: if baselines are meant to travel with the branch, that is between you
and your `.gitignore`.

## Missing and corrupt baselines

A missing pair — both the image and the `.json` absent for a key — returns `null` and
is treated as a new baseline. Any other corruption throws:

- one file without the other
- a sidecar that will not parse
- EACCES after a permissions change
- EMFILE under a run wide enough to exhaust the descriptor table

A CI cache restore that ran out of space, or a `put` killed between its two
writes, both produce exactly a half-written pair — the case that throws.

## Keep baselines in git-LFS

A baseline image is never hand-merged: you take one side. LFS keeps the bytes
out of the object database while the pointer travels with the branch.

```js
import { createLfsStore } from '@variance-authority/store/lfs';

// Run this inside a git repository. The store writes the tracking entry before
// the first image, not on first `put`.
const store = await createLfsStore({ root: '.variance/baselines' });

console.log(JSON.stringify(store.tracking, null, 2));
```

In a fresh repository that prints:

```json
{
  "attributesFile": ".variance/baselines/.gitattributes",
  "pattern": "*-*.webp",
  "added": true,
  "filter": "lfs",
  "diagnostics": []
}
```

and leaves `.variance/baselines/.gitattributes` reading:

```
*-*.webp filter=lfs diff=lfs merge=lfs -text
```

`filter` is what git resolves the `filter` attribute to for a matching path, and
`null` when git could not be run at all. `diagnostics` is empty when
everything was checked, and lists one line per thing that could not be — so an
un-smudged clone does not read as a passing run.

That last case is the one worth naming. An un-smudged checkout — LFS not
installed, or `GIT_LFS_SKIP_SMUDGE` set — hands you about 130 bytes of text
where an image should be, and comparing two of those reports `unchanged` for every
subject in the suite. When `find` reads a pointer, the store runs `git lfs pull
--include=<that file>` and reads the image it fetched. The pull fetches that
file and no other: the pattern is anchored at the work tree's root, a
`lfs.fetchexclude` in your git config does not apply to it, and a path with a
comma gets its own pull, since git-lfs cannot escape a comma. Pointers met while
a pull runs go into the next one. If the image cannot be fetched, the lookup throws a
`RasterStoreError` rather than reporting a missing baseline.

So a CI job can check out with `GIT_LFS_SKIP_SMUDGE=1`, run `git lfs install
--local --skip-smudge`, and download only the baselines of the subjects whose
documents changed. Without that install, git never runs git-lfs: the pull leaves
the pointer, which the lookup refuses naming the install, and
`tracking.diagnostics` says so at open. `describe` reads the `.json`
sidecar and fetches nothing. A sidecar is a pointer only where `.gitattributes`
sends the store's `.json` files to LFS too, and then the lookup refuses it as one, so on such a checkout a
subject whose document did not move passes. `variance doctor --baselines`
reads the head of every image in the root and, where git-lfs is not set up in
its work tree, counts the pointers, names the first and exits 2 before any run;
the composite action asks it before every run. `isLfsPointer(head)`, from
`@variance-authority/core`, is the test both use, `LFS_POINTER_HEAD_BYTES` is how
many leading bytes it needs, and `lfsSetup(cwd, run)` names what keeps git from
running git-lfs.

`createLfsStore` takes:

| option | default | what it decides |
|---|---|---|
| `root` | required | baseline root, laid out exactly as the durable store lays it out |
| `pattern` | `*-*.webp` | which files are tracked, relative to the `.gitattributes` the entry lives in. Only images match by default; the `.json` sidecar next to each is never routed through LFS. A pattern that does not end in `.webp` or `*` is refused, since it would track none of the kept images |
| `attributesFile` | `<root>/.gitattributes` | where the tracking entry lives — the baseline root, not the repository root |
| `cacheRoot` | `root` | where the render cache goes. Defaults to `root`, so cache entries are tracked and committed alongside baselines unless this points outside the work tree |
| `recordRoot` | `root` | where the `.json` sidecars go, passed straight to the durable store. The reason to set it is sharpest here: `pattern` routes the images out of the object database, and the sidecars are the text left behind gaining a revision per document change |
| `verify` | `true` | `false` skips consulting git entirely, fetches included, and records that in `tracking.diagnostics` rather than silently |
| `git` | `runCommand` | the `CommandRunner` git is invoked through — a `(command, args, { cwd }) => Promise<{ code, stdout, stderr }>` function, defaulting to a wrapper around `execFile`, swappable in tests |

Because `git` is injected, all of this is testable without a git repository.

## Lay one store over another

`layBaselines(layer, root, recordRoot)` copies every baseline kept under `layer`
over the store at `root`, both placed by one path template. `variance run` uses
it to compare a pull request with what was accepted there. A path that holds
another subject's baseline is left as it is, and the lookup names both subjects.
The answer is `undefined` when `layer` holds no baseline. Otherwise it says how
many went in as `laid`, and as `overAny` whether the store held any before.

## Bound the render cache

The render cache is keyed by document digest, so it gains an entry for every
edit and is worth nothing after the next one. Left under a committed `root` it
grows without bound. `variance run`, the Playwright fixture and the Vitest
plugin keep it in `renders/` inside
[the cache](https://variance-authority.dev/docs/cache) and sweep it there.
`renderCacheIn(cache)` returns that directory, so a store you build shares the
same cache and the same bound:

```js
import { cacheRootFor } from '@variance-authority/sense/cache-root';
import { createDurableStore, renderCacheIn, sweepRenderCache } from '@variance-authority/store/durable';

const renders = renderCacheIn(cacheRootFor(process.cwd()));
const store = createDurableStore('.variance/baselines', { cacheRoot: renders });

console.log(await sweepRenderCache(renders, { maxAgeMs: 14 * 24 * 60 * 60 * 1000, ceilingBytes: 512 * 1024 * 1024 }));
```

Those are the defaults — two weeks since an entry was last *asked for* (a hit
refreshes the entry's mtime), and 512 MiB after the age cut. The answer reports
`root`, `found`, `removed`, `freed`, `held` and `identities`, so a scheduled
sweep has something to print. It never throws: everything in the cache can be
painted again, so a root that cannot be listed, an entry that cannot be stat-ed
and a file deleted mid-walk all come back as counts rather than an exception.

## Read why a baseline changed

Where baselines are commits, `variance accept --message-file` has already
written the explanation into the commit message: prose for whoever scrolls
`git log`, and below it versioned **trailers** — `Key: value` lines appended
after the body, for a parser rather than a person. A baseline commit looks like
this:

```
chore(variance): regenerate baselines

tighten the card

v1:2c4f9a1e0b7d3856a91c4e2f8b06d735 Card src/Card.tsx 11/14
drift --va-space-3 12px -> 20px over 11 approvals

run 4242 @ 9f8e7d6c5b4a --shape

Variance-Run: v1 eyJjaGFuZ2Vsb2dWZXJzaW9uIjoxLCJydW4iOiI0MjQyIiw…
Variance-Change: v1 eyJmaW5nZXJwcmludCI6InYxOjJjNGY5YTFlMGI3ZDM4…
```

This entrypoint reads those trailers back:

```js
import { readChangelog, wasRead } from '@variance-authority/store/changelog';

// Run this inside the repository holding the baselines.
const answer = await readChangelog({ root: '.variance/baselines', limit: 50 });

if (!wasRead(answer)) {
  console.error(answer.because);
} else {
  for (const line of answer.bounded) console.warn(line);
  for (const commit of answer.commits) {
    console.log(commit.sha, commit.at, commit.record.selection);
    for (const entry of commit.record.entries) {
      console.log(' ', entry.fingerprint, entry.component ?? 'unnamed', `${entry.subjects.length}/${entry.reached}`);
    }
  }
}
```

Against the commit above, that prints:

```
a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4 2026-08-21T10:14:02+10:00 shape
  v1:2c4f9a1e0b7d3856a91c4e2f8b06d735 Card 11/14
```

`sha` is the full forty characters git prints, and `at` is the author date as
git reports it.

`11/14` is the finding: the change was promoted in eleven of the fourteen
subjects it reached, so three are still sitting in the suite. `selection` names
which flag chose the subjects — `named`, `shape` or `all` — because `--all`
names no subject: with `--include-changed` it promotes changed subjects as well
as new ones, and that is regeneration rather than review.

`readChangelog` takes:

| option | default | what it decides |
|---|---|---|
| `root` | required | the baseline root. Only commits that touched a path under it are read — a repository's ordinary commits are not baseline updates, and scanning them would spend the whole log to get the same answer |
| `cwd` | `root` | where git is run |
| `limit` | `200` | commits to read; a reading that hits this cap notes it in `bounded` rather than presenting the window as the whole history |
| `since` | none | a revision to read forward from, exclusive, passed as `<since>..HEAD`. One that does not resolve is a refusal naming it, never an empty answer |
| `git` | `runCommand` | the `CommandRunner` git is invoked through, so this is testable without a repository |

**An empty list is a real answer only when git ran, this is a repository, and no
commit under the root left a record.** Every other case is a refusal:
`wasRead` narrows the union, and `because` names what went wrong. "No baseline
has ever been explained" and "git could not be run" are opposite findings,
and an operator who reads the second as the first goes hunting for a bug in the
writer.

A **shallow clone** is the case that would otherwise pass silently — CI checks
out at depth 1, so a reading there sees one commit and would report it as the
whole history. That is not refused: the answer returns a `bounded` line saying
what it could not see. `bounded` collects the same kind of line for a commit
whose record this reader could not decode, and for a read that stopped because
it hit `limit`.

The reading is over the whole commit message rather than a trailer block at the
end, so a squash merge that folds three baseline commits into one yields three
records instead of none.

## A line other machines may read

`./share` is not a baseline store. It gives you two cells for `publishLine` and
`readLine` in `@variance-authority/core/share`, which keep the latest of what a
run *derived* on one mainline or one branch — a run report, one record per
suite — and the images those name. Everything on a line can be derived again
from the commit it names, which is why losing it costs a rebuild and losing a
baseline costs the comparison. [Sharing an
evaluation](https://variance-authority.dev/docs/sharing) is the operator's side
of it.

A cell stores one manifest per line and replaces it only when it still holds
the version it was read at, so two jobs publishing at once keep both entries
rather than the last one.

`createDirectoryLineCell(root)` keeps `<kind>/<name>/manifest.json` and the
line's entries under `root`, and every image once under `root/images/`. A lock
directory holds the condition, because `mkdir` is atomic on NFS as well as on a
local disk. A directory is what every transport already is on the machine using
it: `actions/cache` restores one, `aws s3 sync` mirrors one, an NFS mount is
one, and a laptop has one.

`createGitLineCell(options)` keeps each line as one commit under a ref in the
repository that hosts your code, so any checkout that can fetch its branch can
read its mainline's record with the credentials it already has:

```js
import { createGitLineCell } from '@variance-authority/store/share';

const cell = createGitLineCell({
  url: 'https://github.com/acme/web.git',
  gitDir: '.variance/share.git',
});
```

`url` is the remote. `gitDir` is a bare repository the cell creates and owns;
it never touches your clone. `namespace` is where the refs sit, `refs/variance`
unless you set it. `reuseMs` is how long a fetched line is read again without
fetching, 0 unless you set it. `timeoutMs` bounds each git command, 60 seconds
unless you set it. `extraHeader` is the header git sends to `url`: the
`http.extraheader` your clone has, where `actions/checkout` writes its token,
or one `variance share` builds from the step's `GITHUB_TOKEN` when the clone
keeps none. The cell gives it to git through the environment
and never writes it to disk.

`gitDescends(options, branch)` answers the question a mainline publish needs
answered: whether one commit of `branch` strictly descends from another. It
fetches the branch's commits alone into `gitDir`, once, and answers `undefined`
when the fetch fails or a commit is not in it.

The cell keeps its lines in a second repository inside `gitDir`, a partial
clone: a fetch brings commits and trees, and a blob comes when it is read.
Publishing a line that already names a thousand images downloads none of them
and sends only the new ones. The ref holds one commit with no parent, so what
the line replaced is the remote's to collect.

---

**[@variance-authority/store](https://variance-authority.dev/reference/packages/store)** is part of [Variance Authority](https://variance-authority.dev) — [documentation](https://variance-authority.dev/docs) · [GitHub](https://github.com/Variance-Authority/variance-authority/tree/main/packages/store) · MIT
