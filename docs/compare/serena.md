# What Serena's language server tools can answer for an agent

Serena is an MCP server that gives a coding agent the operations an editor has:
find a symbol, find its references, rename it, or replace its body. This page
explains where those answers come from, and which question remains open after a
correct rename: which tests run the code you changed.

Written in December 2026 from public sources. Serena and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## The answers come from a language server

By default, [Serena](https://github.com/oraios/serena) starts the language
server for your language and sends the agent's requests to it. Its README lists
more than 40 supported languages. A paid plugin for JetBrains IDEs is the other
backend, and some operations, such as moving a symbol or showing a type
hierarchy, need that plugin.

A language server resolves names by the rules of the language. This matters in
code such as:

```ts
const invoice = createInvoice(order);
invoice.total();
```

Nothing on the second line names the type of `invoice`. A type checker infers
it, so a reference search for `Invoice.total` can include this line and leave
out `total` on an unrelated class. A text search for `total` returns both.

The same knowledge makes edits safer. A rename changes the references that the
server resolved, and the agent does not have to rewrite each file as text.

## A reference is not a test

Now the agent has changed how `Invoice.total` rounds. It asks for references and
receives two production files and `invoice.test.ts`. The test for the checkout
page is absent, because it clicks a button and never names `total`. The list is
correct. It answers "where is this symbol used", and you asked "what should I
run".

You could follow the references of each caller, one level at a time. That shows
which tests could get to the method. It does not show which ones did.

## Add the tests that ran the method

Variance Authority records which code each test ran. After a
recorded run, this command names the test cases that ran one function:

```bash
npm exec -- variance covering --file src/invoice.ts --function total
```

The checkout test is in the answer if it ran `total`, whether or not it mentions
the name. The two tools fit one edit in this order:

| Step | Ask |
| --- | --- |
| Find every use, including inferred types | Serena |
| Rename or replace the body | Serena |
| Find the tests that ran the old body | `variance covering` |

The record has to exist first. You
[set up the suite to record](../test-level-coverage.md) and run it once. The
answer describes that run: a test you wrote afterwards is not in it, and a case
that ran the method may assert nothing about the total.

## When Serena is enough

You do not need a record to move through code, understand a type or rename a
symbol. `variance ask uses` lists import sites and the member uses whose type is
written in the code. For a type that must be inferred, it
[directs you to a language server](../agent-questions.md#route-from-the-evidence).
Serena already gives your agent one. In a project whose whole suite finishes in
a few seconds, run all of it after the edit and skip the second tool.
