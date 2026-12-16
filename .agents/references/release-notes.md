# Turn a release into a page

How one published release becomes a page on
[variance-authority.dev/releases](https://variance-authority.dev/releases) and
an entry on
[GitHub releases](https://github.com/Variance-Authority/variance-authority/releases).
The [`release-writer`](../agents/release-writer.md) agent does it on request,
once `main` carries the version. Nothing in CI runs it and no check waits for it.

The two have different readers:

| | Page: `docs/releases/<x.y>.md` | GitHub release |
|---|---|---|
| Reader | Somebody busy, deciding in a minute whether this release is for them | Somebody upgrading, or looking for the change that affected them |
| Says | What they can do now that they could not do before | Every change, its packages, its commit, the diff, and a link to the page |
| Written by | The agent | `tools/release-notes.mjs` |

## One page per minor line

A page covers the published versions of one `x.y` line, patches included. A
version that was never published could not be installed, so its changes belong
to the next published one. The tool counts them that way.

The version `main` carries may have its page before it is on npm: the site
deploys from the release, so the page goes live with it. Give it the month as
its date, on the page and in the index, and write the day once it is published.
If `main` moves to another version first, the page moves to that number.

```bash
node tools/release-notes.mjs 0.36             # every change the page is chosen from
node tools/release-notes.mjs 0.36.0 --github  # the body of the GitHub release
```

## Choose before you write

Read every change. Then put each in one pile:

1. **A new thing the reader can do.** A command, a runner, a language, an
   answer they could not get. This is the page.
2. **Something they already do that is now different enough to notice.** Much
   faster, much cheaper, works where it did not.
3. **Something that stops working, or that they must do.** A removed name, a
   changed default, a record format that is written again once. This is *Before
   you upgrade*.
4. **Everything else.** Fixes, refactors, internal exports, wording, answers
   that were wrong in a corner. It stays on GitHub and is not mentioned, not
   even as "and many fixes".

Most changes are pile 4. A release of 150 changes usually has three to five
things in pile 1. Changes that are steps of one capability are one thing: five
commits on one page of the report are "a page you can open", once.

Ask of each candidate: *would somebody tell a colleague about this?* If the
only honest answer is "they would be glad it was fixed", it is pile 4.

A small release gets a small page. One with nothing in piles 1 and 2 says in two
sentences what it was for. Never inflate it.

## The page

```markdown
# 0.36: Open a whole test run in your browser

One paragraph: the situation the reader knows, then what they can do about it
now. It is also the page's search description.

The command, what it prints, and one sentence on how to read that.

## Run only the tests a Python change needs

The same again, shorter: the situation, the command, a link to the page that
explains it.

## Also new

- What is new, first; then who it helps, in a line or two.

## Before you upgrade

- **Who this is for:** what to do, with the old name and the new one, and why.

---

0.36.0, released 28 November 2026.
[Every change in this release](https://github.com/…/releases/tag/…).
```

- **The title names the biggest thing**, as something the reader gets. Not
  "Improvements to X", not a list of three.
- **A heading says what the reader can do**, so the headings alone are the
  release. Three to five sections at most, the biggest first.
- **Start from the reader's situation**, then the capability, then the command.
  "A test fails on CI and not on your machine" comes before the flag.
- **150 to 450 words**, and up to 600 when the release is a large one. The
  concept's own page has the detail; link to it.
- **One command or short output per section**, when it shows more than a
  sentence does. Copy output from the change or from a run, never invent it.
- **Every number comes from the changes**, with what it was measured on. No
  number is better than a number without its repository.
- **Leave out *Also new* and *Before you upgrade* when they are empty.**
- **The last line lists each published version of the line with its date**, and
  links the GitHub release of each. The tool prints both.

## The voice

Somebody who built this is telling a colleague good news. A first version of
these pages had the facts right and read like a summary of a changelog: a cold
reader said "nobody is telling me good news". What changed it:

- **Open with a moment the reader has had.** "It failed on CI, you ran it again,
  and it passed. You still do not know why." A first sentence that lists
  features is the changelog again.
- **Show the output, then say where to look.** "Look at `consumers only`. That
  is code in your package that only somebody else's tests run." One biggest
  thing gets this room; the others stay short.
- **"We" may speak**, where a person would: a recommendation ("we suggest you
  start with the comment alone"), a decision, a mistake of ours. Once or twice a
  page, never to announce that we are pleased.
- **Say who each upgrade line is for**, first and in bold: "You host Tribunal",
  "Everyone". A reader skips the lines that are not theirs. When there are more
  than six, group them by reader.
- **Say what a thing is for before its name.** A flag, an option or a product
  name nobody introduced stops the reader; give it half a sentence or leave it
  out.
- **The story and the output are the same story.** A page that promises a click
  and prints a server request, or says three seconds above `3.1 ms`, loses the
  reader at the part that should convince them.
- **Say it when there is nothing to change**, in one sentence at the end.
- **Vary the openings.** Three sections that start "You can now" read as a
  form that somebody filled in.

Warm is not loud: no "excited", no "powerful", no exclamation mark.

## True of that release

A release page is written about one version, and is not updated when a later
one changes the same thing. So it is the one place in `docs/` that has dates
and compares with before, as
[`docs/AGENTS.md`](../../docs/AGENTS.md#docs-is-not-a-work-log) allows.
Everything else there applies: the register, plain words, concepts linked at
first mention, no link to an ADR, a spec or the journal.

- Name each command as that version has it. Check it against the CLI's help at
  the release's tag; the command check leaves these pages out, because a later
  rename does not make an old page wrong.
- A changelog entry is a claim by whoever wrote the change. Where a sentence
  depends on a detail that entry leaves unclear, read the change:
  `git show <commit>`, or the file at the release's tag.
- Never promise what comes next.

## Publish it

1. Write `docs/releases/<x.y>.md`.
2. Add its row at the top of [`docs/releases/README.md`](../../docs/releases/README.md).
   The site finds the page by itself; `tools/releases.check.ts` refuses a page
   with no row and a row with no page.
3. `yarn check tools/releases.check.ts tools/docs-links.check.ts tools/docs-entrypoints.check.ts`.
4. Open a `docs` pull request. The site shows the page after the next deploy,
   which a release does.
5. When asked to publish, the version is on npm and the page is approved,
   create the GitHub release on the tag that exists, one for each published version:

   ```bash
   node tools/release-notes.mjs 0.36.0 --github > notes.md
   gh release create '@variance-authority/cli@0.36.0' --verify-tag --title 0.36.0 --notes-file notes.md
   ```

   Add `--latest=false` for any version that is not the newest.
