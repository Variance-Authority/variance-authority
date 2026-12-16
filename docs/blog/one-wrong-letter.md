# How can a search find a name that is spelled differently?

Somebody asks you to find the code that gets the current user. You type `getUsr`. The code says `get_user`. You are right about everything except the spelling, and the search shows nothing.

Programmers spell one thing in many ways, and mostly not by mistake. Python writes `get_user` where JavaScript writes `getUser`. One person writes `message` and the next writes `msg`. A web header has been called `Referer`, with a letter missing, since the 1990s, and [its own standard](https://www.rfc-editor.org/rfc/rfc9110#field.referer) prints *[sic]* beside it. The word is `referrer`, and that is what you will type.

This post takes four kinds of difference, from the easy one to the impossible one. Each needs another trick. We try the tricks on [Django](https://www.djangoproject.com), a Python web framework of 2,760 source files, where you can find all four.

| You type | The code says | What differs |
| --- | --- | --- |
| `getUser` | `get_user` | How the words are joined |
| `http_referrer` | `HTTP_REFERER` | One letter |
| `msg` | `message` | Most of the letters are left out |
| `visitor came from` | `HTTP_REFERER` | Everything |

## Why an ordinary search says no

A search tool such as [ripgrep](https://github.com/BurntSushi/ripgrep) looks for the letters you typed, in that order. That is a strength. It can give up on a place in the text at the first wrong letter, so it goes through a large project in no time, and what it shows you is certainly there.

It is also the whole problem. At the first letter that differs it gives up, and it can't tell "almost" from "not at all". `getUser` in Django: 0 files. `get_user`: 27 files.

## The first difference: how the words are joined

`getUser`, `get_user`, `GET_USER` and `get-user` are the same two words, said in four accents. You remember the words. The accent belongs to the language, or to the file.

So remove the accent. Make every letter small, and throw away everything that is neither a letter nor a digit:

```text
getUser     →  getuser
get_user    →  getuser
GET_USER    →  getuser
```

Do this to your question and to the code, and compare the results. This is called folding, and it is cheap. It is also more useful inside one language than you would think. In Django's main folder, 678 names exist in more than one such form. `LANGUAGE_CODE` is a setting, and `language_code` is a variable that holds its value. `AUTH_USER` and `auth_user` both exist too.

Folding has a price. Once the spaces and the underscores are gone, the computer can't see where one word stops and another begins. Remember that, because in a minute it will play a joke on us.

## The second difference: one letter

Now `http_referrer`. Folding gives `httpreferrer`, and the code folds to `httpreferer`. Still different, by a single `r`.

The slow way to forgive is easy to describe. Put your word against every position in every file, and count how many letters you would have to repair. If the answer is one or zero, report the line. It works. It also does a little table of arithmetic at every position of every file, and nearly all of that work is spent on files that contain nothing like your word.

It would be better to know which files to skip before reading any of them.

### Cut the word into pieces

Take your folded word, and write down every group of three neighbours:

```text
typed      httpreferrer    htt ttp tpr pre ref efe fer err rre rer
in code    httpreferer     htt ttp tpr pre ref efe fer ere rer
```

These pieces are called trigrams. (If the size can vary, they are n-grams.) Compare the two rows. One letter is different, and still eight of your ten pieces are in the correct word as well. Only `err` and `rre` were lost, both from the place where the extra letter is.

That is the whole idea. **A wrong letter damages the pieces around it, and leaves the rest alone.** One slip can spoil at most three pieces, or four when two neighbours change places.

### Cut it in half

There is a second useful cut. Split the typed word into two halves, and leave out the letter in the middle. (It is left out for the slip where two neighbours change places. Without this gap, that slip could reach into both halves at once.)

```text
httpre  f  errer
```

One slip can't be in both halves. It is in the left one, or in the right one, or on the letter between. So if a file contains a word that is one slip away from yours, then at least one half is in it exactly as you typed it, with all of its pieces. Here the slip is in the right half. The left one, `httpre`, is untouched.

### Write a list for every file, once

Now the preparation. Before anybody searches, go through each file once, fold it, and write down which three-letter pieces it contains. A file in Django has about 520 different ones. After that, a question about a word is a question about the lists, and the files can stay closed.

We asked for `http_referrer`:

| Step | Files left |
| --- | --- |
| Every Python file | 2,760 |
| The list has all the pieces of one half | 423 |
| The list also has at least six of the ten pieces, because one slip spoils four at most | 354 |
| Open the file, and compare letter by letter | 8 |

The slow comparison still happens, but for 354 files. The other 2,406 were ruled out without being opened. And all 8 files at the end do mention the header.

### A list is allowed to be wrong in one direction

Look at the last step again. The lists named 354 files, and 346 of them were useless. How can a list be so wrong?

It knows which pieces are in a file. It doesn't know where. A file can have `htt` from an address, `ref` from *reference*, `fer` from *different* and `err` from *error*, and never mention a referrer. So a list can prove that a word is **not** there. To prove that it is, you open the file.

This also makes the lists cheap. If "maybe" is allowed to be wrong, a tool can store a list carelessly, in very little space, as long as it never says "no" by accident. The usual way to do this is called a [Bloom filter](https://en.wikipedia.org/wiki/Bloom_filter), and it is a lovely small machine for another day.

## The short word that fools it

Let us go back to the beginning and try `getUsr`. It folds to `getusr`, which has only four pieces: `get`, `etu`, `tus`, `usr`. One slip can spoil three or four of them, so the rule "at least so many must survive" now says "at least none". The halves are `get` and `sr`. The slip may be in `get`, and then `sr` must be somewhere in the file. But `sr` has two letters, so it has no piece, and a list of pieces can't say whether it is there. Every file is a "maybe", and we have to open all 2,760.

And what do we find? Our own tool, [Variance Authority](../README.md), searches this way when the exact word is nowhere. It found 215 lines in Django's main folder. The right ones are there, and the very first on the list was this:

```text
# more appropriate, and the AllValuesFieldListFilter won't get used for it.
```

There is no user in that sentence. But fold it, and `get used` becomes `getused`, and inside it is `getuse`, one letter away from `getusr`. Nobody did anything wrong: folding removed the space, forgiving changed one letter, and the two of them together found a user where there was none. `widget.use_fieldset` came for the same reason.

So the more you forgive, the more you must think about the order of the answers. A tool that forgives should try the exact word first, say clearly that it found nothing and is now guessing, and put the closest guesses on top. And it should forgive long words more than short ones. In a word with twelve letters, one letter is a detail. In a word with six it is a sixth of everything you said.

## The third difference: most letters are missing

Now `msg` and `message`. How many letters must you repair? Four, in a word that has three. And the pieces? `msg` has exactly one piece, `msg`, and `message` doesn't contain it. Everything we have built is useless here.

In Django it matters. 330 files contain `message`, and 473 contain `msg`. Search for one of them, and you find hundreds of places. Nothing tells you that you are seeing half of the story.

But look at how a person makes such a short form. Nobody writes `gsm` or `ssa`. They keep the first letter, drop the vowels or the tail, and keep the order:

```text
m e s s a g e
m   s     g        in order, starting with the same letter

c o n t e x t
c     t   x
```

So ask another question. Not "how many letters are different?", but **"can I find my letters in this word, in order, with gaps?"** This is the rule behind the box in your editor that opens `UserProfile.tsx` when you type `uprof`.

Many words pass such a test. For `msg`, dozens of the words in Django's code do: *message*, *missing*, *multiprocessing*. We need one more hint to choose between them, and the simplest is: take the one that the project uses most. We tried that with 34 short forms that programmers like:

| Short form | First choice | Right? |
| --- | --- | --- |
| `ctx` | `context` | yes |
| `usr` | `user` | yes |
| `mgr` | `manager` | yes |
| `cmd` | `command` | yes |
| `pwd` | `password` | yes |
| `btn` | `between` | no, it means *button* |
| `tmp` | `template` | no, it means *temporary* |
| `auth` | `author` | no, *authentication* comes third |

It was right for 26 of the 34, and the misses are as interesting as the hits. `btn` became `between` because Django is a server: its Python code says *between* to databases, and almost never mentions a button. In the code of a web page, the same rule would have found the button. A short form has no meaning of its own. It means whatever the project talks about.

## The fourth difference: another word

You don't know what the header is called. You type *visitor came from*, and the code says `HTTP_REFERER`. There is no shared piece. No letters are in order. You can fold, forgive and fill the gaps as long as you like, because all of it works on letters, and what the two have in common isn't in the letters.

Somebody has to know that these mean the same. It can be a list of synonyms that a person wrote. It can be a comment, if the author was kind and wrote both words side by side. It can be a model that has read a lot of text and learned which words appear in the same company. Or it can be you: think about what the thing *must* touch, and search for that. A visitor's previous page arrives in a web header, the headers in Django are in `request.META`, and the files that read it are a short list that you can go through.

## Which trick first?

From cheap and certain to expensive and vague:

| The trick | Finds | Can also find |
| --- | --- | --- |
| Exact letters | What you typed | Nothing else |
| Folding | Other ways to join words | Words glued together by accident |
| One letter, with pieces | Slips, other spellings | A short word that is near everything |
| Letters in order | Short forms | Any word long enough |
| Meaning | Other words | Anything, with confidence |

Start at the top. Go down when a row finds nothing, or when you suspect that it found only half, as with `msg`. A tool that begins at the bottom always has an answer, and you won't know when to believe it.

## Where it stops working

- **A wrong word that is also a real word.** If you type `stale` and meant `state`, the exact search finds `stale`, and no trick is even asked.
- **Two slips.** Both halves can be damaged, and the rule with the halves no longer holds. You can cut the word into three parts, but each is shorter and rules out fewer files.
- **Other alphabets.** "A letter or a digit" was written by somebody thinking in English. A name with `é` or `ß` needs more care when you fold it.
- **Two things with one name.** All of this helps you find a name. It can't tell you which `user` is yours. [Another post](who-calls-this.md) is about that.

## Try it

Pick a word that has a short form, such as `message`, `context` or `error`. Count the files in your project that have the long form, then the files that have the short one:

```bash
rg -l -w message | wc -l
rg -l -w msg | wc -l
```

If both numbers are large, think of the last time you searched for one of them and believed that you had seen everything.

For single letters, [ugrep](https://github.com/Genivia/ugrep#fuzzy) has a fuzzy mode: `ug -Z -i http_referrer` allows one letter to be missing, extra or different. With any tool you can use the halves by hand. Cut your word in the middle, and search for each part, with upper and lower case treated as the same.

[Google Code Search](https://swtch.com/~rsc/regexp/regexp4.html) used the same three-letter lists to run regular expressions over a very large collection of public code, and its author explains how.

## How this was run

Run on 16 December 2026, on [Django](https://github.com/django/django) at `976cd713ff`.

- The files are all the `.py` files except translations. The steps for `http_referrer` come from a short script that folds each line and does what the post describes. Its lists are exact sets, not Bloom filters. With a Bloom filter the second and third numbers would be a little larger.
- Variance Authority 0.39.0, built from source, uses the same steps with a Bloom filter for each file, and opens the files directly when there are few. `variance ask grep --query getUsr --from django/` gives the 215 lines. It does not expand short forms: a search for `msg` finds only `msg`.
- The 678 names are groups with the same words in the same order and more than one way of writing them, counting underscores at the start.
- For the short forms, we split every name in the code into words, and counted how many times each word appears in the different names of each file. The 34 short forms are our own choice, and so is the opinion about which first choice is right.
- We did not run ugrep. The option is from its documentation.
