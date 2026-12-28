# It's Friday #12: States are not journeys

A test suite may reach both a loading state and an error state without ever moving from loading to error. If the defect is a late response or stale state, the order is the whole problem. This week, the test-growth work began to distinguish a collection of states from the transitions between them.

*Retrospective edition. Development through 2026-12-11; written later from the linked public record.*

## Seeing both ends is not seeing the move

[PR #2329](https://github.com/Variance-Authority/variance-authority/pull/2329) describes a React component that can reach loading, success and failure. One case may go from loading to success; another may render failure independently. A list of reached states does not prove a case exercised loading followed by failure in the same mounted component.

```text
loading → success     observed transition
failure               observed state
loading → failure     not established by those two observations
```

The PR adds a reading of moves between component states and names when a move is unread. Its description lists requirements for story recording, React's development build and function components. Those conditions define the evidence; they are not incidental installation details.

## The same idea reaches ordinary objects

[PR #2421](https://github.com/Variance-Authority/variance-authority/pull/2421) extends the idea to certain plain objects passed through calls, such as a store or cache entry. Two calls in one case on the same identified object can describe a move. A call that cannot be associated with the relevant object remains unread.

This suggests a broader testing question: not only “which values existed?” but “which sequence did this particular thing actually go through?” An observed transition is still not a complete journey, and an unobserved one may reflect a recording limit as well as a missing test.

## A crash is not necessarily an assertion

The same concern with what evidence proves appears in [PR #2331](https://github.com/Variance-Authority/variance-authority/pull/2331). When a deliberate code break makes a test crash before a check, the test noticed something went wrong, but that is not the same as an assertion rejecting the changed behaviour. The PR distinguishes such language errors from proof by a test check.

Together, these changes point towards a more demanding picture of test quality: values, identities, ordering and the reason a test failed all matter. A list of covered lines is a useful beginning; it is not the end of the explanation.
