# Misspelled since the 1990s

When you follow a link, your browser tells the next site where you came from, in a header called `Referer`. The word is `referrer`. The header has been missing a letter since the 1990s, and [the standard itself](https://www.rfc-editor.org/rfc/rfc9110#field.referer) prints *[sic]* beside the name. So if you can spell, and you search a codebase for that header by the correct word, you will miss it.

That one is famous, but a much more ordinary version happens every day. Somebody asks you to find the code that gets the current user, you type `getUsr`, and the code says `get_user`. You were right about everything except the spelling, and the search shows you an empty page, as if there were no users.

Most of the time nobody has made a mistake. Python writes `get_user` where JavaScript writes `getUser`, and one person writes `message` where the next one writes `msg`. In this post we take four kinds of difference, from the easy one to the impossible one, and since each of them needs a different trick, we will try the tricks on [Django](https://www.djangoproject.com), a Python web framework of 2,760 source files where all four can be found.

| You type | The code says | What differs |
| --- | --- | --- |
| `getUser` | `get_user` | How the words are joined |
| `http_referrer` | `HTTP_REFERER` | One letter |
| `msg` | `message` | Most of the letters are left out |
| `visitor came from` | `HTTP_REFERER` | Everything |

## The search did exactly what you asked

A search tool such as [ripgrep](https://github.com/BurntSushi/ripgrep) looks for the letters you typed, in that order, and this is its great strength. It can give up on a place in the text at the first wrong letter, so it goes through a large project in no time, and whatever it shows you is certainly there.

It is also the whole problem, because a tool that gives up at the first wrong letter can't tell "almost" from "not at all". Ask it for `getUser` in Django and you get 0 files, while `get_user` is in 27.

## The same words in four accents

`getUser`, `get_user`, `GET_USER` and `get-user` are the same two words, pronounced in four accents. What you remember is the words, while the accent belongs to the language, or to the file, or to whoever was there first. So the first trick is to remove the accent, by making every letter small and throwing away everything that is neither a letter nor a digit:

```text
getUser     →  getuser
get_user    →  getuser
GET_USER    →  getuser
```

Do this both to your question and to the code, and compare the results. It is called folding, it is cheap, and it is more useful inside a single language than you might expect. In Django's main folder, 678 names exist in more than one such form: `LANGUAGE_CODE` is a setting and `language_code` is a variable that holds its value, and `AUTH_USER` and `auth_user` both exist too.

Folding has a price, though. Once the spaces and the underscores are gone, the computer can't see where one word stops and another begins. Please remember that, because in a minute it is going to play a joke on us.

## One letter

Now for `http_referrer`. Folding turns it into `httpreferrer`, and the code into `httpreferer`, so we are still apart by a single `r`.

The slow way to forgive that is easy to describe. You hold your word against every position in every file, count how many letters you would have to repair, and report the line if the answer is one or zero. It works, but it does a little table of arithmetic at every position of every file, and nearly all of that work is spent on files that contain nothing like your word. What we would like is to know which files to skip before reading any of them.

### Cut the word into pieces

Take your folded word, and write down every group of three neighbours:

```text
typed      httpreferrer    htt ttp tpr pre ref efe fer err rre rer
in code    httpreferer     htt ttp tpr pre ref efe fer ere rer
```

These pieces are called trigrams (or n-grams, if the size can vary). Compare the two rows and you will see that although one letter is different, eight of your ten pieces are in the other word as well. Only `err` and `rre` were lost, and both of them come from the place where the extra letter is.

That is the whole idea. **A wrong letter damages the pieces around it, and leaves the rest alone.** One slip can spoil at most three pieces, or four when two neighbours change places.

### Cut it in half

There is a second useful cut. Split the typed word into two halves, and leave out the letter in the middle. (The gap is there for the slip where two neighbours change places, which could otherwise reach into both halves at once.)

```text
httpre  f  errer
```

One slip can't be in both halves, because it has to be in the left one, or in the right one, or on the letter between them. So if a file contains a word that is one slip away from yours, at least one half is in that file exactly as you typed it, with all of its pieces. Here the slip is in the right half, and the left one, `httpre`, is untouched.

### Write a list for every file, once

Now comes the preparation. Before anybody searches, we go through each file once, fold it, and write down which three-letter pieces it contains, which for a file in Django is about 520 different ones. After that a question about a word becomes a question about the lists, and most of the files can stay closed.

This is what happened when we asked for `http_referrer`:

| Step | Files left |
| --- | --- |
| Every Python file | 2,760 |
| The list has all the pieces of one half | 423 |
| The list also has at least six of the ten pieces, because one slip spoils four at most | 354 |
| Open the file, and compare letter by letter | 8 |

The slow comparison still happens, but only for 354 files, and the other 2,406 were ruled out without being opened. All 8 files at the end do mention the header.

### A list is allowed to be wrong in one direction

You may have noticed something embarrassing in that last step: the lists named 354 files, and 346 of them were useless. The reason is that a list knows which pieces are in a file but not where they are. A file can have `htt` from an address, `ref` from *reference*, `fer` from *different* and `err` from *error*, and never mention a referrer. A list can therefore prove that a word is **not** there, and to prove that it is, you have to open the file.

This is also what makes the lists cheap. If "maybe" is allowed to be wrong, a tool can store a list quite carelessly, in very little space, as long as it never says "no" by accident. The usual way to do this is called a [Bloom filter](https://en.wikipedia.org/wiki/Bloom_filter), and it is a lovely small machine for another day.

## And then our own search found a user in "get used"

Let us go back to the beginning and try `getUsr`. It folds to `getusr`, which has only four pieces: `get`, `etu`, `tus` and `usr`. One slip can spoil three or four of them, so the rule that said "at least so many must survive" now says "at least none". The halves are `get` and `sr`, and if the slip is in `get`, then `sr` must be somewhere in the file, but `sr` is two letters long, so it has no piece, and a list of pieces can't say whether it is there. Every file becomes a "maybe", and all 2,760 have to be opened.

What we found when we opened them was not entirely what we had hoped for. Our own tool, [Variance Authority](../README.md), searches this way when the exact word is nowhere, and it came back with 215 lines from Django's main folder. The right ones were among them. The very first on the list was this:

```text
# more appropriate, and the AllValuesFieldListFilter won't get used for it.
```

There is no user in that sentence. But if you fold it, `get used` becomes `getused`, and inside that sits `getuse`, one letter away from `getusr`. This is the joke we promised. Folding removed the space, forgiving changed one letter, each of them did exactly what it was built for, and together they found a user where there was none. `widget.use_fieldset` came for the same reason.

So the more a tool forgives, the more it has to think about the order of its answers. It should try the exact word first, say clearly that it found nothing and is now guessing, and put the closest guesses on top. And it should forgive long words more than short ones, because in a word with twelve letters one letter is a detail, while in a word with six it is a sixth of everything you said.

## Nobody writes `gsm`

Next come `msg` and `message`, where you would have to repair four letters in a word that has three. The pieces don't help either, since `msg` consists of exactly one, `msg`, and `message` doesn't contain it. Everything we have built so far is useless here, and in Django it matters: 330 files contain `message` and 473 contain `msg`, so searching for either one gives you hundreds of places and no hint that you are seeing half of the story.

But look at how a person makes such a short form. Nobody writes `gsm` or `ssa`. People keep the first letter, drop the vowels or the tail, and leave the rest in order:

```text
m e s s a g e
m   s     g        in order, starting with the same letter

c o n t e x t
c     t   x
```

So we should stop asking how many letters are different and ask something else: **"can I find my letters in this word, in order, with gaps?"** This is the rule behind the box in your editor that opens `UserProfile.tsx` when you type `uprof`.

Many words pass such a test. For `msg`, dozens of the words in Django's code do, among them *message*, *missing* and *multiprocessing*, so we need one more hint to choose between them, and the simplest is to take the one that the project uses most. We tried that with 34 short forms that programmers like:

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

It was right for 26 of the 34, and the misses are as interesting as the hits. `btn` became `between` because Django is a server, whose Python code says *between* to databases and almost never mentions a button. In the code of a web page the same rule would have found the button. A short form has no meaning of its own, it means whatever the project talks about.

## When no letter is right

The last case is the one where you don't know what the header is called at all. You type *visitor came from*, and the code says `HTTP_REFERER`. The two share no pieces and have no letters in order, and you can fold, forgive and fill the gaps for as long as you like, because all of that works on letters, and what these two have in common isn't in the letters.

Somebody has to know that they mean the same. That can be a list of synonyms written by a person, or a comment whose author was kind enough to use both words side by side, or a model that has read a lot of text and learned which words appear in the same company. It can also be you, if you think about what the thing *must* touch and search for that instead. A visitor's previous page arrives in a web header, the headers in Django are in `request.META`, and the files that read it make a list short enough to go through by hand.

## Which trick first?

Here they are again, from cheap and certain to expensive and vague:

| The trick | Finds | Can also find |
| --- | --- | --- |
| Exact letters | What you typed | Nothing else |
| Folding | Other ways to join words | Words glued together by accident |
| One letter, with pieces | Slips, other spellings | A short word that is near everything |
| Letters in order | Short forms | Any word long enough |
| Meaning | Other words | Anything, with confidence |

Start at the top, and go down when a row finds nothing, or when you suspect that it found only half, as with `msg`. A tool that begins at the bottom always has an answer, and you will never know when to believe it.

## Where it stops working

- **A wrong word that is also a real word.** If you type `stale` and meant `state`, the exact search finds `stale`, and no trick is even asked.
- **Two slips.** Both halves can be damaged, and then the rule with the halves no longer holds. You can cut the word into three parts instead, but each is shorter and rules out fewer files.
- **Other alphabets.** "A letter or a digit" was written by somebody thinking in English, and a name with `é` or `ß` needs more care when you fold it.
- **Two things with one name.** All of this helps you find a name, and none of it can tell you which `user` is yours. [Another post](who-calls-this.md) is about that.

## Try it

Pick a word that has a short form, such as `message`, `context` or `error`, and count the files in your project that have the long one, then the files that have the short one:

```bash
rg -l -w message | wc -l
rg -l -w msg | wc -l
```

If both numbers are large, think of the last time you searched for one of them and believed that you had seen everything.

For single letters, [ugrep](https://github.com/Genivia/ugrep#fuzzy) has a fuzzy mode, where `ug -Z -i http_referrer` allows one letter to be missing, extra or different. With any other tool you can use the halves by hand: cut your word in the middle and search for each part, with upper and lower case treated as the same.

And if you would like to see the three-letter lists do something far more ambitious, [Google Code Search](https://swtch.com/~rsc/regexp/regexp4.html) used them to run regular expressions over a very large collection of public code, and its author explains how.

## How this was run

Run on 16 December 2026, on [Django](https://github.com/django/django) at `976cd713ff`.

- The files are all the `.py` files except translations. The steps for `http_referrer` come from a short script that folds each line and does what the post describes. Its lists are exact sets, not Bloom filters. With a Bloom filter the second and third numbers would be a little larger.
- Variance Authority 0.39.0, built from source, uses the same steps with a Bloom filter for each file, and opens the files directly when there are few. `variance ask grep --query getUsr --from django/` gives the 215 lines. It does not expand short forms: a search for `msg` finds only `msg`.
- The 678 names are groups with the same words in the same order and more than one way of writing them, counting underscores at the start.
- For the short forms, we split every name in the code into words, and counted how many times each word appears in the different names of each file. The 34 short forms are our own choice, and so is the opinion about which first choice is right.
- We did not run ugrep. The option is from its documentation.
