# How can a search find a word you spelled wrong?

In August 2023, [Vue Query](https://tanstack.com/query) began to warn people who called it in the wrong place: *composables like "uesQuery()" should only be used inside a "setup()" function*. There is no `uesQuery`. Two letters had changed places, the message was copied into five files, and it stayed that way for five weeks. Retype that whole sentence with the name spelled correctly, search the code for it, and you get nothing. A search that forgives one slip finds it. It can do that quickly by cutting words into pieces of three letters, and this post cuts one up to show why it works.

## Wrong letters are normal

A name can be wrong in two places: in the code, like `uesQuery`, or in your question. You remember `focusManager` and type `focusManger`. For the search it is the same problem, and from here we follow the second case.

We looked at how people get words wrong in one project. In the history of TanStack Query, 185 commits mention a typo or a spelling. We took the words those commits repaired, and kept the real misspellings: 86 of them. In 81, one slip separates the wrong word from the right one:

| The slip | Wrong | Right |
| --- | --- | --- |
| A letter is missing | `refetchInteval` | `refetchInterval` |
| A letter is extra | `visibillitychange` | `visibilitychange` |
| A letter is different | `seperate` | `separate` |
| Two neighbours changed places | `isEnabeld` | `isEnabled` |

So a search doesn't have to forgive everything. These are mistakes that survived into the code, and nobody keeps a history of mistyped searches, but a search that forgives one slip already repairs 81 of these 86.

## Why an ordinary search says no

[ripgrep](https://github.com/BurntSushi/ripgrep) looks for the letters you typed, in that order. One letter is different, so nothing matches. `rg focusManger` finds 0 lines in TanStack Query, which mentions `focusManager` in 13 files. That is not a defect. Exact search is fast because it can give up on a place in the text at the first wrong letter.

The slow way to forgive is easy to describe. Take your word, put it against every position in every file, and count how many letters you must repair. If the count is one or zero, report the line. It works, and it does a small table of arithmetic at every position. In a large repository most of that work is done on files that have nothing like your word in them.

It would be better to know which files to skip before reading any of them.

## Cut the word into pieces

Write your word in small letters, and take every group of three neighbours:

```text
typed      focusmanger      foc ocu cus usm sma man ang nge ger
correct    focusmanager     foc ocu cus usm sma man ana nag age ger
```

These pieces are called trigrams, or n-grams when the size can vary. Compare the two rows. One letter is missing, and most of the pieces are still there: seven of the nine you typed are also in the correct word. Only `ang` and `nge` were spoiled, because only they touch the place where the letter was lost.

This is the whole idea. **A slip damages the pieces around it, and leaves the rest alone.** One slip can spoil at most three pieces, or four when two neighbours change places.

Now cut the typed word in two, and leave out the letter in the middle: `focus`, m, `anger`. One slip can't damage both halves. Even a swap of two neighbours can't, because the letter between the halves keeps them apart. So a file that contains the right word must contain all the pieces of at least one half, exactly as you typed them.

## Make a list for every file, once

Before anybody searches, go through each file and write down which three-letter pieces it contains. Then a question about a word becomes a question about the lists. We did this for the 1,260 source files of TanStack Query and asked for `focusManger`:

| Step | Files left |
| --- | --- |
| Every source file | 1,260 |
| The list has all of `foc ocu cus`, or all of `ang nge ger` | 131 |
| The list also has at least five of the nine pieces, because one slip spoils four at most | 86 |
| Read the file, and compare letter by letter | 13 |

The slow comparison still happens, on 86 files and not on 1,260. The other 1,174 were ruled out without being opened.

Look at the last step. The lists named 86 files and 13 were right. One of the wrong ones is `useQuery.ts` in Vue Query. It has `cus` from *custom*, `man` from *manually*, `ang` and `nge` from *changes*, `ger` from *trigger*, and never mentions a focus manager. The list can only prove that a word is **not** in a file. To prove that it is there, you read the file.

That one-sided answer also makes the lists cheap. A list that sometimes says "maybe" by mistake costs one extra read. So a tool can store it as a short row of bits, where two pieces may share a bit by accident. That structure is called a Bloom filter. The mistake it must never make is "no" for a file that has the word, and it can't make it, because a bit that was set stays set.

## Where it stops working

- **Short words.** `form` is one slip away from `from`, `for`, `fort` and `farm`. In a word of four letters, one slip is a quarter of it. Tools set a minimum length.
- **A wrong word that is also a real word.** If you type `stale` and meant `state`, the search finds `stale` and has no reason to doubt you.
- **Two slips.** Both halves can be damaged, and the rule with the halves no longer holds. You can cut the word into three parts, and each part is shorter and rules out fewer files.
- **A different word.** This is the important one. The code that notices when you return to a browser tab calls it `visibilitychange`. You might search for *come back to the tab*. These share no useful pieces, and no repair of letters connects them. Ask which browser event must be behind the behaviour, and search for that: six files in TanStack Query mention `visibilitychange`, and the only one that is not a test is the answer.

## Try it

[ugrep](https://github.com/Genivia/ugrep#fuzzy) has this built in: `ug -Z focusManger` allows one letter to be missing, extra or different. It counts a swap of two letters as two changes, so for a swap you need `-Z2`. Our own tool, [Variance Authority](../README.md), does it by itself when the exact word is nowhere. If you have neither, search for the two halves, one after the other. `rg -i focus` finds the file, among many others, and `rg -i anger` doesn't. Now you know why.

The same pieces work for more than typos. [Google Code Search](https://swtch.com/~rsc/regexp/regexp4.html) used a list of trigrams to run regular expressions over a very large collection of public code, and its author explains how.

## How this was run

Run on 16 December 2026, on the [TanStack Query fork](https://github.com/Variance-Authority/tanstack-query-example) at `9cacdddf8`.

- The file counts come from a short script that does the steps above on JavaScript and TypeScript files, with upper and lower case and punctuation removed. Variance Authority 0.39.0, built from source, uses the same steps with a Bloom filter per file. It applies the filter only when many files are in question, because a few are quicker to read. `variance ask grep --query focusManger --from packages/query-core` found the name in 11 files: the ones connected to that folder by imports.
- The misspellings come from word-by-word differences in the commits whose message contains "typo", "spelling" or "misspel". We counted words of five letters or more that were replaced by one other word up to three letters away, and removed by hand the changes that were not misspellings. A word with more slips than that is not in the count.
- We did not run ugrep. The option is from its documentation.
