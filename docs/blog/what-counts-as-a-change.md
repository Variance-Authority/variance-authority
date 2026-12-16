# You edited a comment. Did the code change?

You fix a spelling mistake in a comment. One tool says nothing happened. Another runs the tests of that function again. A third builds the whole project again. All three looked at the same edit, and each is sure of its answer.

They disagree because none of them looks at your code the way you do. Each makes something out of it first: a text, a list of words, a tree, a program. Then it compares that with yesterday's. This post makes these things one after another from a single Python function, and shows which edits each of them can't see.

The function is in [itsdangerous](https://github.com/pallets/itsdangerous), a small library that signs data so that a visitor can't change it. Here it is, a little shortened:

```python
def base64_decode(string):
    """Base64 decode a URL-safe string of bytes or text."""
    string = want_bytes(string)
    string += b"=" * (-len(string) % 4)
    return base64.urlsafe_b64decode(string)
```

It puts back some `=` signs at the end of a text and then decodes it. We will edit it, and two of its neighbours in the same file, six times.

## Why tools don't compare the files themselves

To say whether a file changed, you need the old one. A tool could keep a copy of every file it has ever looked at, and compare them letter by letter. It is simpler to keep a *fingerprint*: a calculation that takes a text of any length and gives back a short number. The same text always gives the same number, and one changed letter gives a completely different one.

```text
the function                                    eb6673b5
the same, with one comment added                6768abcf
```

Eight characters in place of a file, and they are quick to compare. (Real tools use longer numbers, so that two texts don't get the same one by accident.)

But look at what happened. We added `# put the padding back`, and the fingerprint changed. By this method, the function is different now. It is, if a function is a piece of text.

## First way: the text

A text fingerprint sees every letter, every space and every empty line. Nothing escapes it, and it understands nothing. It can't tell a rewritten function from a deleted empty line.

Git works this way. So do most build caches. For them it is a good choice, and we will come back to why.

## Second way: the words

To a programming language, the text is only the beginning. The first thing a language does with your file is to cut it into words: `string`, `+=`, `b"="`, `*`, `(`. These are called tokens. Spaces between them are gone. (Python keeps the spaces at the start of a line, because there they mean something.) Comments are dropped here too, because they are for people.

Make the fingerprint from the list of tokens, and the comment disappears:

```text
                               text        tokens
the function                   eb6673b5    221e937c
a comment added                6768abcf    221e937c
extra parentheses added        bb24ffe9    e181dae0
```

The extra parentheses are still there. `(-len(string) % 4)` and `((-len(string)) % 4)` mean the same, and they are different lists of words.

[sem](https://github.com/Ataraxy-Labs/sem) is a tool that uses this idea. It is a kind of `git diff` that doesn't say "line 31 changed". It says "the function `base64_decode` changed". It finds the functions with a parser, and for each one it makes a fingerprint of the tokens, without the comments. (It also notes how they are nested, so it already has one foot in the next section.) When the text of a function is different and this fingerprint is the same, sem marks the change as not structural. You can let your eyes pass over it.

## Third way: the tree

After the words comes the grammar. The language builds a tree that says what belongs to what. For `b"=" * (-len(string) % 4)` it is this:

```text
multiply
├── b"="
└── remainder
    ├── minus
    │   └── call len
    │       └── string
    └── 4
```

There are no parentheses in this tree, and none are missing. They were instructions for building it: "do this part first". Once it is built, the shape says the same thing. So a fingerprint of the tree doesn't change when you add a pair that was not necessary.

What about the docstring? To you, `"""Base64 decode…"""` is a comment with more quotes. To Python it is a value. The program can read it while it runs, and some programs do, to print it as help. So it is in the tree, and if you change one word in it, the fingerprint is different.

## Fourth way: the program

Python doesn't run the tree either. It turns it into a list of small instructions, called bytecode, and stores them in a folder that you have surely seen, `__pycache__`. We can compare the instructions.

For our edits they say the same as the tree, with one exception that you can choose. Start Python with the option `-OO`, and it leaves the docstrings out. Now the edit of the docstring is no change at all. The same edit, in the same file, and the answer depends on how somebody is going to start the program.

Here is everything together, with a last column for a tool that has to decide what to do:

| The edit | Text | Tokens, as sem sees them | Tree | Program | Program with `-OO` | Tests run by testmon |
| --- | --- | --- | --- | --- | --- | --- |
| An empty line | changed | same | same | same | same | 0 |
| A comment | changed | same | same | same | same | 0 |
| Extra parentheses | changed | changed | same | same | same | 0 |
| A docstring | changed | changed | changed | changed | same | 270 |
| A renamed argument | changed | changed | changed | changed | changed | 296 |
| `(4 - len(string)) % 4` | changed | changed | changed | changed | changed | 269 |

[pytest-testmon](https://testmon.org) runs only the tests that your edit can affect. It remembers which blocks of code each test ran, with a fingerprint for each block. Its column follows the tree exactly. The numbers are large because this little library uses these functions nearly everywhere.

From the text to the program, each step throws more away and forgives more edits. So why doesn't everybody simply compare the program?

## The edit that changed nothing

Look at the bottom row. We replaced `-len(string) % 4` with `(4 - len(string)) % 4`. It is ordinary arithmetic: adding 4 doesn't change the remainder after a division by 4. The result is the same for every text in the world, and every column says "changed". 269 tests ran to find out that nothing had happened.

Then we wanted a real bug for this table, and took out the minus sign: `len(string) % 4`. Now a text with three letters gets three `=` signs where it should get one. Surely that is broken. The 269 tests ran, and all 269 passed.

Our first thought was that the tests were weak. We tried 50,000 random texts on both versions, and the results were the same every time. Here is why. The number of signs is wrong only when the length leaves a remainder of 1 or 3. With 3, the function adds two signs too many, and Python's decoder doesn't mind extra signs at the end. With 1, no number of signs can help: such a text is never valid, and both versions end with the same error.

So we had written a mistake that isn't one, and we had to understand a decoder to see it. No fingerprint can do that. **A fingerprint compares how a thing is written, at one level or another. It doesn't know what the thing does.** In general, no program can decide for every pair of programs whether they do the same. [This was proved in 1951](https://en.wikipedia.org/wiki/Rice%27s_theorem).

That is why the tests ran, and why it was right to run them. The tool couldn't know. It could only refuse to guess.

## Why would anybody use the text?

A build cache keeps the *result* of some work and gives it back when the same work is asked for again. Suppose it ignored comments. Then one day you delete one of these:

```python
x = load()  # type: ignore
import settings  # noqa: F401
```

The first comment tells a type checker to be quiet about this line, and the second tells a linter. Without them, the checks fail. The language drops its comments, but the tools around it read some of them. Python even has [a special comment](https://peps.python.org/pep-0263/) that says which alphabet the file is written in.

And a comment does one thing even to the program. It moves every line below it down by one. The program remembers those line numbers, beside its instructions. (We left them out of our table.) So the next error message says "line 34" where it used to say "line 33". For a test that checks an error message, or for a debugger, that is a change.

A cache that serves every tool can't know what each of them reads. So it uses the text, and is sometimes slow, and never wrong in this way. The question is not which fingerprint is the best. It is what the one who asks is able to see.

> Leave out only what your question can't notice.

A unit test can't notice a comment. A linter can. `python -OO` can't notice a docstring, and a page of help is made of them.

## What goes into the fingerprint?

There is another way to make the decision, and Python itself uses it. When you import a file, Python doesn't want to build the instructions again if it can take the ones it stored. Reading the whole file to make a fingerprint would cost time, so by default it looks at two things: when the file was last saved, and how long it is.

We tried to fool it, in both directions.

| What we did | What Python did |
| --- | --- |
| Saved the file again without changing it | Built the instructions again, for nothing |
| Changed `return 1` to `return 2`, and set the clock on the file back | Ran the old program, and returned 1 |

The second one needs a strange situation: the same length and the same time. It isn't impossible. Some tools set the time of every file to one fixed value, to make their results repeatable. For them Python has [another mode](https://peps.python.org/pep-0552/), which makes the fingerprint from the text. With it, both rows of the table came out right.

This is the other half of every such tool. It can be wrong about *how* it compares, and it can be wrong about *what it looked at*. A new version of a library, another version of Python, a setting in the environment: your file has the same fingerprint as yesterday, and it does something else. When a cache hands you an old result, look first for a thing that nobody included.

## Where it stops working

- **Moved code.** Move a function to another file, and most fingerprints of that file change, though the function didn't. Tools that make one for each function, as sem does, can follow it.
- **Renamed things.** We renamed an argument from `num` to `number`. For the function it is nothing. For a caller who writes `int_to_bytes(num=5)` it is the end. Whether it matters depends on code that is somewhere else.
- **Small and large.** Two fingerprints are equal or different. They never say that the edit was tiny.
- **Our own tool does worse here.** [Variance Authority](../README.md) ignores comments when it compares JavaScript. In Python it goes by the changed lines, so an edited comment inside a function runs the tests of that function. It should look at the tree, as testmon does.

## Try it

In a Python project, take any file and ask for its tree before and after an edit:

```bash
python -c "import ast, sys; print(ast.dump(ast.parse(open(sys.argv[1]).read())))" file.py | shasum
```

Add a comment, add an empty line, put two spaces after an `=`: the number stays. Change a docstring, and it doesn't.

Then try your build. Run it twice, and it should have nothing to do the second time. Add a comment to the file that most others import, and run it again. Ask of everything that runs now: could this step have seen the comment?

## How this was run

Run on 16 December 2026, on itsdangerous at `672971d`, with Python 3.15.2.

- The fingerprints are CRC-32 numbers, of the complete function and not of the shortened one. Yours may differ with another version of Python, in the same pattern.
- The edits are in `encoding.py`, in three functions: the comment and the arithmetic are in `base64_decode`, the empty line and the docstring are in `base64_encode`, and the parentheses and the new name are in `int_to_bytes`. The library has 297 tests.
- sem 0.30.1 was built from source. "Same" in its column means that `sem diff --json` reports `structuralChange: false`. It named the right function in every row that changed one.
- pytest-testmon 2.4.2, with pytest 9.2.0.
- "Program" compares the instructions, the names and the constants, and leaves out the line numbers.
- Variance Authority 0.39.0, built from source.
