<p align="center"><img src="https://variance-authority.dev/mark.svg" alt="Variance Authority mark" width="72"></p>

# @variance-authority/cli

**`variance` answers questions about your code, your tests and your screens
from the command line.** It reads an index of your repository and a record of
what each test ran, so it can say who uses a function, which tests a change
needs, and what looks different after it.

<p align="center">
  <img src="https://variance-authority.dev/readme/cli.svg" alt="Your code, your test runs and your screens go into one command, which answers who uses it, which tests ran it and what looks different" width="780">
</p>

## Get started

```bash
npm install --save-dev @variance-authority/cli
npx variance index --wait
npx variance ask search --query "words that describe the code"
```

The last command lists the matching functions, classes and types, and the
package or file each is in. It needs Node 22.15 or newer and no configuration.

| To ask about | Set up first |
| --- | --- |
| Your code | Nothing more: `variance index` has read it |
| Your tests | Add Variance to [your test runner](https://variance-authority.dev/docs/supported-frameworks#record-which-tests-ran-each-line), then run the suite once |
| Your screens | [A visual review config](https://variance-authority.dev/start/cli) that says where your screens come from, and a browser |

## Your code

| What you want to know | Command |
| --- | --- |
| Where is this name declared, and who uses it? | [`variance ask`](https://variance-authority.dev/agents/questions) |
| Which files can my change affect? | [`variance reach`](https://variance-authority.dev/docs/cli-reference#reach-what-a-diff-reaches-for-a-pipe) |
| What layers do my packages form? | [`variance layers`](https://variance-authority.dev/docs/boundaries) |
| Does an import break a rule we wrote? | [`variance restrictions`](https://variance-authority.dev/docs/boundaries#restrictions-say-what-is-not-allowed) |

Languages: JavaScript, TypeScript, Python, Rust, Java, Kotlin, Swift, and
stylesheets. [What each one supports](https://variance-authority.dev/docs/polyglot).

## Your tests

### Run less

| What you want to know | Command |
| --- | --- |
| Which tests can I skip for this change? | [`variance select`](https://variance-authority.dev/docs/how-to-choose-tests) |
| How many CI jobs is this suite worth? | [`variance shards`](https://variance-authority.dev/docs/sharding) |

### Trust them more

| What you want to know | Command |
| --- | --- |
| Which tests ran this line? | [`variance covering`](https://variance-authority.dev/docs/cli-reference#covering-which-tests-covered-this-line) |
| How much of the code does each suite run? | [`variance coverage`](https://variance-authority.dev/docs/cli-reference#coverage-how-much-each-kind-of-suite-runs-and-what-changed-it) |
| Did a test run the code this change edited? | [`variance review`](https://variance-authority.dev/docs/cli-reference#review-what-a-change-did-for-the-person-merging-it) |
| Which code does no test guard yet? | [`variance grow`](https://variance-authority.dev/docs/cli-reference#commands) |
| Which tests still pass when this code is broken? | [`variance proves`](https://variance-authority.dev/docs/cli-reference#commands) |
| Do the tests from before my change pass on the new code? | [`variance janus`](https://variance-authority.dev/docs/janus) |
| What would test selection have skipped on my pull requests? | [`variance trial`](https://variance-authority.dev/docs/cli-reference#trial-what-selection-would-have-skipped) |

### Find out what happened

| What you want to know | Command |
| --- | --- |
| Why did this GitHub Actions run fail? | [`variance culprit`](https://variance-authority.dev/docs/cli-reference#culprit-why-a-run-on-a-branch-went-red), with the GitHub CLI signed in |
| What did this test do, step by step? | [`variance story`](https://variance-authority.dev/docs/test-stories) |
| Which code slows down faster than its input grows? | [`variance story --growth`](https://variance-authority.dev/docs/quadratic-complexity) |

[`variance view`](https://variance-authority.dev/docs/view) reports every
recorded suite on one HTML page.

## Your screens

| What you want to do | Command |
| --- | --- |
| Compare every screen with its approved image | [`variance run`](https://variance-authority.dev/start/cli) |
| Read what changed, as text, JSON or HTML | [`variance report`](https://variance-authority.dev/docs/cli-reference#html-report) |
| Approve the changes you meant | [`variance accept`](https://variance-authority.dev/start/cli) |
| See why an approved image changed | [`variance changelog`](https://variance-authority.dev/docs/cli-reference#changelog-explain-a-baseline-update) |
| Send the run to your team's review app | [`variance push`](https://variance-authority.dev/docs/cli-reference#push-put-a-build-in-front-of-a-reviewer) |

## In CI and with an agent

| Where | Use |
| --- | --- |
| GitHub Actions | [`Variance-Authority/action`](https://github.com/Variance-Authority/action) comments on the pull request |
| Another CI | [The commands and their exit codes](https://variance-authority.dev/docs/cli-reference#exit-codes) |
| A coding agent with a shell | [The two skills this package carries](https://variance-authority.dev/agents/cli#point-an-agent-at-it), or [`llms.txt`](https://variance-authority.dev/llms.txt) |
| An MCP client | [`variance serve`](https://variance-authority.dev/agents/mcp) |
| Your own tool | [The same functions as a library](https://variance-authority.dev/docs/cli-reference#use-as-a-library), and the config schema at `@variance-authority/cli/schema` |

The [CLI reference](https://variance-authority.dev/docs/cli-reference) has every
command, flag and config field.

---

**[@variance-authority/cli](https://variance-authority.dev/reference/packages/cli)** is part of [Variance Authority](https://variance-authority.dev) — [documentation](https://variance-authority.dev/docs) · [GitHub](https://github.com/Variance-Authority/variance-authority/tree/main/packages/cli) · MIT
