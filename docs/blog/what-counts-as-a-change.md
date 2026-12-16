# You edited a comment. Did the code change?

You change a word in a comment. One tool runs no tests. Another lists every test that imports the file. A third builds 40 packages again. They disagree about whether anything happened, because none of them looks at your code the way you do. Many turn it into a short code, a fingerprint, and compare it with the one from yesterday. This post makes a few fingerprints, to show how the choice of what goes in decides what counts as a change.

## A fingerprint for a text

Comparing two versions of a large project letter by letter is slow, and you would have to keep the old version. So tools keep a fingerprint instead: a calculation that takes a text of any length and returns a short number, usually written with the digits 0 to 9 and the letters a to f. The same text always gives the same number. Change one letter, and the number is completely different.

Here is a small Python function, and the fingerprint of its text:

```python
def validate(x):
    """Check x."""
    return x > 0
```

```text
2a91e132
```

Now we add the line `# must be positive` above the `return`, and calculate again: `2e7cb2c8`. A different number. By this fingerprint, the code changed.

A text fingerprint sees everything: comments, spaces, the order of imports. That is its strength. With a long enough number it misses practically no edit, and it can't tell you whether the edit matters.

## A fingerprint for the meaning

Python doesn't run your text. First it reads the text and builds a tree: here is a function, here is its argument, here is a comparison. Comments and extra spaces help people, and the tree has no place for them.

So calculate the fingerprint from the tree:

| The edit | Fingerprint of the text | Fingerprint of the tree |
| --- | --- | --- |
| The original | `2a91e132` | `4d85be65` |
| `# must be positive` added | `2e7cb2c8` | `4d85be65` |
| `return (x   >   0)` | `dcb3dda8` | `4d85be65` |
| `"""Check the value."""` | `0e3d60a5` | `b039cfaa` |

The comment disappeared, and so did the spaces. The docstring did not. To a person, `"""Check x."""` is a comment with more quotes. To Python it is a value that the program can read while it runs, and some programs do: they print it as help text. The tree keeps it, so its fingerprint changes.

## Four tools, one comment

Now the disagreement has an explanation. We edited a comment and asked four tools, each in a project it can work with. Two of them use fingerprints, and all four had to decide what to compare:

| Tool | What it compares | What a comment does |
| --- | --- | --- |
| [pytest-testmon](https://testmon.org) | The tree, for each block of code | Runs nothing |
| [Turborepo](https://turborepo.dev), its build cache | The text of every file in a package | Builds 40 of 40 packages again |
| [Vitest](https://vitest.dev/config/changed) `--changed` | Which files git says are different | Lists every test that imports the file |
| [Variance Authority](../README.md), our own | The code without comments in JavaScript; the changed lines in Python | Selects nothing in JavaScript; in Python, every test that ran those lines |

testmon also behaves as the table of fingerprints predicts for a docstring. We reworded one, and it ran the nine tests that use that function. And our tool does worse than testmon on the Python comment. A comment inside a function is a changed line of that function, and we don't look at it more closely than that.

Is Turborepo wrong to build 40 packages again? They are the package we edited and the ones that depend on it, so each could contain the result. Look at what it promises. It stores the *result* of a build and gives it back without building. If the comment would appear in the output, or in a source map, or if a tool reads it, the stored result would be wrong. It does not know which tools you run, so it compares everything.

## Comments that are code

Here is why the careful choice is not silly. These are all comments:

```ts
// @ts-expect-error
/* webpackChunkName: "chart" */
// eslint-disable-next-line
/** @jsx h */
```

Delete the first one, and the type check fails. Delete the second, and a file in your build gets another name. The last one changes the program itself: it tells the compiler which function to call for each piece of JSX. A language ignores its comments, and the tools around it read some of them.

So there is no single correct fingerprint. **The right one leaves out only what your question can't see.** A test can't see `# must be positive`. A linter that checks comments can.

## Where it stops working

- **The same meaning, written differently.** Change `count * 2` to `2 * count`, or rename a local variable. Every number is different, and the program does the same thing. No fingerprint of this kind knows what code *means*; the tree is only a little closer to it than the text.
- **The same code, with something new around it.** Your file has the fingerprint it had yesterday, and the library it calls has a new version. A fingerprint covers what went into it and nothing else. When a cache returns a stale result, look first for an input nobody included.
- **How much.** Two fingerprints are equal or different. They never say whether the edit was small.

## Try it

Run your build twice, and it should be immediate the second time. Then add a comment to the file that most others import, and run it again. Whatever runs now takes the comment for a change, or isn't cached at all. Ask, for each task, whether it could see the comment. The linter could. Could your unit tests?

## How this was run

Run on 16 December 2026.

- The fingerprints are CRC-32 in Python, of the source text and of `ast.dump(ast.parse(source))`. The tree fingerprint depends on the version of Python, so yours may be different numbers with the same pattern. testmon's calculation differs in detail, and rests on the parsed code too.
- pytest-testmon was run on [itsdangerous](https://github.com/pallets/itsdangerous), where we edited a comment in one function and the docstring of another. Turborepo 2.11.15 was run on [our repository](https://github.com/Variance-Authority/variance-authority) with one `build` task, and Vitest 4.1.2 on a [TanStack Query fork](https://github.com/Variance-Authority/tanstack-query-example). Variance Authority 0.39.0, built from source, was run on all three projects.
- The 40 packages are every package we build.
