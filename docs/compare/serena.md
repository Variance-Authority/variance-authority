# What Serena's language server tools can answer for an agent

Serena is an MCP server that gives a coding agent the operations an editor has:
find a symbol, find its references, rename it, or replace its body. This page
takes one method, `Invoice.total`, to explain where those answers come from, and
which question remains open after a correct edit: which tests run the code you
changed.

Written in December 2026 from public sources. Serena and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## Nothing on the line names `Invoice`

Here is a call to that method, as an agent might meet it:

```ts
const invoice = createInvoice(order);
invoice.total();
```

The second line does not name the type of `invoice`, so a text search for
`total` returns this call together with `total` on an unrelated class. A type
checker infers the type, which is why a reference search for `Invoice.total` can
include this line and leave the unrelated class out.

[Serena](https://github.com/oraios/serena) gives the agent that second kind of
search. By default it starts the language server for your language, which
resolves names by the rules of that language, and sends the agent's requests to
it. Its README lists more than 40 supported languages. The other backend is a
paid plugin for JetBrains IDEs, and some operations, such as moving a symbol or
showing a type hierarchy, need that plugin.

The same knowledge makes edits safer, because a rename changes the references
that the server resolved, and the agent does not have to rewrite each file as
text.

## The checkout test is not in the list

Now suppose the agent changes how `Invoice.total` rounds. The name stays the
same and the result does not, so you want to know which tests to run. The agent
asks for references and receives two production files and `invoice.test.ts`. The
test for the checkout page is absent, because it clicks a button and never names
`total`.

The list is still correct. It answers "where is this symbol used", and you asked
"what should I run". You could go on from there and follow the references of
each caller, one level at a time, but that shows which tests could get to the
method, not which ones did.

## Which tests did run `total`

Which ones did is something a test run can record. Variance Authority records
which code each test ran, and after a recorded run this command names the test
cases that ran one function:

```bash
npm exec -- variance covering --file src/invoice.ts --function total
```

If the checkout test ran `total`, it is in this answer, whether or not it
mentions the name. So the two tools fit one edit, in this order:

| Step | Ask |
| --- | --- |
| Find every use, including inferred types | Serena |
| Rename or replace the body | Serena |
| Find the tests that ran the old body | `variance covering` |

The last step has a cost, because the record has to exist first: you
[set up the suite to record](../test-level-coverage.md) and run it once. The
answer then describes that run, so a test you wrote afterwards is not in it. And
a case that ran the method may assert nothing about the total.

## When Serena is enough

You do not need a record to move through code, understand a type or rename a
symbol. For the two lines above, Serena is also the better one to ask:
`variance ask uses` lists import sites and the member uses whose type is written
in the code, and for a type that must be inferred, it
[directs you to a language server](../agent-questions.md#route-from-the-evidence).
Serena already gives your agent one.

The size of the suite matters too. In a project whose whole suite finishes in a
few seconds, run all of it after the edit and skip the second tool. The checkout
test then runs with the others, and nobody has to know whether it uses
`total`.
