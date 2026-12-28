# It's Friday #4: Questions that can be combined

A useful question about a codebase often has more than one condition. Which file declares a name, is reachable from a particular page, and imports a given dependency? This week, development joined source questions together and used recorded evidence to narrow a different kind of work: which pages need another visual run.

*Retrospective edition. Development through 2026-10-16; written later from the linked public record.*

## The problem with intersecting short answers

Suppose each of two searches returns its first fifty matches. The file that satisfies both questions might be number fifty-one in each result. Intersecting the displayed lists would miss it even though each full answer contains it.

[PR #317](https://github.com/Variance-Authority/variance-authority/pull/317) describes an intersection of whole source questions before the final answer is limited. The operands remain different kinds of question—such as a declaration lookup and an import relationship—but the resulting files satisfy all the supplied conditions.

```text
files declaring a name ─┐
                        ├→ files satisfying both questions
files reachable here ───┘
```

The difference is not a cleverer spelling of a search. It is preserving the full input to a combined question before deciding what to show. A limited display can be useful, but a limit should not silently become part of the meaning of an intersection.

## A page can carry several kinds of evidence

[PR #361](https://github.com/Variance-Authority/variance-authority/pull/361) tackles a related but separate decision. A page run can record browser code, server code attributed to a page's journey, and files the page says it showed. The next visual run can use those readings to select pages affected by a change.

This is not the same operation as the source-question intersection above. Both developments make an answer depend on more than one source of information, but page selection combines evidence to decide what to rerun. The PR describes a wider run when a changed input cannot be attributed, such as CSS or build configuration in its example. That boundary is as important as the narrowing: a missing reading is not evidence that no page is affected.

## How much precision is comfortable?

[PR #411](https://github.com/Variance-Authority/variance-authority/pull/411) adds suite-level choices for selection precision, from broader file-based relationships towards finer recorded regions. It makes a useful tradeoff visible: a team can start with a wider net and choose a finer one as its confidence in the recording grows. More precision can save work; it also demands a clear account of what was measured and what the choice excludes.
