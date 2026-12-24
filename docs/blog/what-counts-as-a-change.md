# One comment, three different answers

You fix a spelling mistake in a comment. One tool says that nothing happened, another runs the tests of that function again, and a third builds the whole project again. All three looked at the same edit, and each of them is perfectly sure of its answer.

It is tempting to conclude that two of them are wrong, but they simply aren't looking at the same thing. None of them sees your code the way you do. Each makes something out of it first, which may be a text, a list of words, a tree or a program, and then compares that with the one it made yesterday. In this post we make all four of them, one after another, from a single Python function, and see which edits each of them is blind to. Along the way we also try to break the function properly, and that goes less well than we planned.

The function is in [itsdangerous](https://github.com/pallets/itsdangerous), a small library that signs data so that a visitor can't change it. Here it is, a little shortened:

```python
def base64_decode(string):
    """Base64 decode a URL-safe string of bytes or text."""
    string = want_bytes(string)
    string += b"=" * (-len(string) % 4)
    return base64.urlsafe_b64decode(string)
```

It puts back some `=` signs at the end of a text and then decodes it. We will edit it, and two of its neighbours in the same file, six times.

## Eight characters in place of a file

To say whether a file changed, you need the old one. A tool could keep a copy of every file it has ever looked at and compare them letter by letter, but it is simpler to keep a *fingerprint*, which is a calculation that takes a text of any length and gives back a short number. The same text always gives the same number, and one changed letter gives a completely different one.

```text
the function                                    eb6673b5
the same, with one comment added                6768abcf
```

That is eight characters to compare in place of a whole file. (Real tools use longer numbers, so that two texts don't get the same one by accident.) But look at what happened when we added `# put the padding back`: the fingerprint changed, and so by this method the function is now a different function. Which it is, if a function is a piece of text.

## First, the text

A fingerprint of the text sees every letter, every space and every empty line. Nothing escapes it, and it understands nothing, so it can't tell a rewritten function from a deleted empty line. Git works this way, and so do most build caches, and for them it is a good choice, for a reason we will come back to.

## Then the words

To a programming language the text is only the beginning. The first thing a language does with your file is to cut it into words, such as `string`, `+=`, `b"="`, `*` and `(`, which are called tokens. The spaces between them are gone. (Python keeps the spaces at the start of a line, because there they mean something.) Comments are dropped here too, because they are for people. So if you make the fingerprint from the list of tokens, the comment disappears:

```text
                               text        tokens
the function                   eb6673b5    221e937c
a comment added                6768abcf    221e937c
extra parentheses added        bb24ffe9    e181dae0
```

The extra parentheses are still visible, because `(-len(string) % 4)` and `((-len(string)) % 4)` mean the same and are nevertheless different lists of words.

One tool that uses this idea is [sem](https://github.com/Ataraxy-Labs/sem), a kind of `git diff` that doesn't tell you "line 31 changed" but "the function `base64_decode` changed". It finds the functions with a parser, and for each one it makes a fingerprint of the tokens, without the comments. (It also notes how they are nested, so it already has one foot in the next section.) When the text of a function is different and this fingerprint is the same, sem marks the change as not structural, and you can let your eyes pass over it.

## Then the tree

After the words comes the grammar, and the language builds a tree that says what belongs to what. For `b"=" * (-len(string) % 4)` it is this one:

```text
multiply
├── b"="
└── remainder
    ├── minus
    │   └── call len
    │       └── string
    └── 4
```

There are no parentheses in this tree, and yet none are missing. They were instructions for building it, a way of saying "do this part first", and once it is built the shape says the same thing. That is why a fingerprint of the tree doesn't change when you add a pair that was not necessary.

The docstring is a more interesting guest. To you, `"""Base64 decode…"""` is a comment with more quotes. To Python it is a value, which the program can read while it runs, and some programs do exactly that in order to print it as help. So it is in the tree, and if you change one word in it, the fingerprint is different.

## And finally the program

Python doesn't run the tree either. It turns it into a list of small instructions called bytecode, and stores them in a folder that you have surely seen, `__pycache__`. We can compare those as well, and for our edits they say the same as the tree, with one exception that you can choose. If you start Python with the option `-OO`, it leaves the docstrings out, and then the edit of the docstring is no change at all. It is the same edit in the same file, and the answer depends on how somebody is going to start the program.

Here is everything together, with a last column for a tool that has to decide what to do about it:

| The edit | Text | Tokens, as sem sees them | Tree | Program | Program with `-OO` | Tests run by testmon |
| --- | --- | --- | --- | --- | --- | --- |
| An empty line | changed | same | same | same | same | 0 |
| A comment | changed | same | same | same | same | 0 |
| Extra parentheses | changed | changed | same | same | same | 0 |
| A docstring | changed | changed | changed | changed | same | 270 |
| A renamed argument | changed | changed | changed | changed | changed | 296 |
| `(4 - len(string)) % 4` | changed | changed | changed | changed | changed | 269 |

The tool in the last column is [pytest-testmon](https://testmon.org), which runs only the tests that your edit can affect. It remembers which blocks of code each test ran, with a fingerprint for each block, and its column follows the tree exactly. The numbers are large because this little library uses these functions nearly everywhere.

From the text to the program, each step throws more away and forgives more edits, so you may be wondering why everybody doesn't simply compare the program.

## The bug that wasn't

Look at the bottom row. We replaced `-len(string) % 4` with `(4 - len(string)) % 4`, which is ordinary arithmetic, because adding 4 doesn't change the remainder after a division by 4. The result is the same for every text in the world, and still every column says "changed", and 269 tests ran to find out that nothing had happened.

At this point we wanted a real bug for the table, so we took out the minus sign and left `len(string) % 4`. Now a text with three letters gets three `=` signs where it should get one, which is surely broken. The 269 tests ran, and all 269 passed.

Naturally our first thought was that the tests were weak. So we tried 50,000 random texts on both versions, and the results were the same every time, at which point we had to go and find out how our own bug worked. The number of signs is wrong only when the length leaves a remainder of 1 or 3. With 3, the function adds two signs too many, and Python's decoder doesn't mind extra signs at the end. With 1, no number of signs can help, because such a text is never valid, and both versions end with the same error.

In other words, we had set out to write a mistake and failed, and it took an understanding of the decoder to see it. No fingerprint can do that for you. **A fingerprint compares how a thing is written, at one level or another. It doesn't know what the thing does.** Nor is this a matter of waiting for a better tool, since in general no program can decide for every pair of programs whether they do the same, and [this was proved in 1951](https://en.wikipedia.org/wiki/Rice%27s_theorem). So the tests ran, and it was right to run them, because the tool couldn't know and had the good manners not to guess.

## Why would anybody use the text?

A build cache keeps the *result* of some work, and gives it back when the same work is asked for again. Suppose it ignored comments, and then one day you deleted one of these:

```python
x = load()  # type: ignore
import settings  # noqa: F401
```

The first comment tells a type checker to be quiet about this line, and the second tells a linter, so without them the checks fail. The language drops its comments, but the tools around it read some of them, and Python even has [a special comment](https://peps.python.org/pep-0263/) that says which alphabet the file is written in.

A comment does one thing even to the program, which is to move every line below it down by one. The program remembers those line numbers beside its instructions (we left them out of our table), so the next error message says "line 34" where it used to say "line 33". For a debugger, or for a test that checks an error message, that is a change.

A cache that serves every tool can't know what each of them reads, so it uses the text, and it is sometimes slow and never wrong in this way. Asking which fingerprint is the best turns out to be the wrong question, because it depends on what the one who asks is able to see.

> Leave out only what your question can't notice.

A unit test can't notice a comment, but a linter can. `python -OO` can't notice a docstring, while a page of help is made of them.

## Python looks at the clock

There is another way to make the decision, and Python itself uses it. When you import a file, Python doesn't want to build the instructions again if it can take the ones it stored, and since reading the whole file to make a fingerprint would cost time, by default it looks at only two things: when the file was last saved, and how long it is. Naturally we tried to fool it, in both directions.

| What we did | What Python did |
| --- | --- |
| Saved the file again without changing it | Built the instructions again, for nothing |
| Changed `return 1` to `return 2`, and set the clock on the file back | Ran the old program, and returned 1 |

The second one needs a strange situation, with the same length and the same time, but it isn't impossible, because some tools set the time of every file to one fixed value in order to make their results repeatable. The people who work on Python thought of them too, and there is [another mode](https://peps.python.org/pep-0552/) that makes the fingerprint from the text. With it, both rows of the table came out right.

This is the other half of every such tool. It can be wrong about *how* it compares, and it can be wrong about *what it looked at*. With a new version of a library, another version of Python, or a setting in the environment, your file has the same fingerprint as yesterday and does something else. So when a cache hands you an old result, look first for a thing that nobody included.

## Where it stops working

- **Moved code.** Move a function to another file, and most fingerprints of that file change, though the function didn't. Tools that make one for each function, as sem does, can follow it.
- **Renamed things.** We renamed an argument from `num` to `number`. For the function it is nothing, and for a caller who writes `int_to_bytes(num=5)` it is the end. Whether it matters depends on code that is somewhere else.
- **Small and large.** Two fingerprints are equal or different, and they never tell you that the edit was tiny.
- **One tool, two languages.** A tool that reads several languages may look at the tree in one and at the changed lines in another. One that we tried ignores comments in JavaScript, while in Python an edited comment inside a function runs the tests of that function. So if your project mixes languages, try the comment in each of them.

## Try it

In a Python project, take any file and ask for its tree before and after an edit:

```bash
python -c "import ast, sys; print(ast.dump(ast.parse(open(sys.argv[1]).read())))" file.py | shasum
```

If you add a comment, add an empty line, or put two spaces after an `=`, the number stays. If you change a docstring, it doesn't.

Then try your build. Run it twice, and it should have nothing to do the second time. Now add a comment to the file that most others import, run it again, and ask of every step that runs now whether it could have seen the comment.

## How this was run

Run on 16 December 2026, on itsdangerous at `672971d`, with Python 3.15.2.

- The fingerprints are CRC-32 numbers, of the complete function and not of the shortened one. Yours may differ with another version of Python, in the same pattern.
- The edits are in `encoding.py`, in three functions: the comment and the arithmetic are in `base64_decode`, the empty line and the docstring are in `base64_encode`, and the parentheses and the new name are in `int_to_bytes`. The library has 297 tests.
- sem 0.30.1 was built from source. "Same" in its column means that `sem diff --json` reports `structuralChange: false`. It named the right function in every row that changed one.
- pytest-testmon 2.4.2, with pytest 9.2.0.
- "Program" compares the instructions, the names and the constants, and leaves out the line numbers.
- The tool that treats comments differently in two languages is [Variance Authority](../README.md) 0.39.0, which we build.
