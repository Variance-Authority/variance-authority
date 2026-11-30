# First principles

**No magic, and not alone.** We build [Variance Authority](README.md) so the
person who asks for something can see what we did, where and why. The request
sets the action. The answer names the evidence and where it runs out. We work
through interfaces the tools around us already use. When we give a runner a
list of tests to skip, we owe the person reading it an explanation of what
justified the skips.

## Keep the territory in view

Every map leaves something out. Use each measure for the question it can
answer, then step back and look at the whole product in use. Every line in
checkout can be covered and a paid order can still fail to reach the shop.
To understand whether the product works, follow what the person using it
needs to happen across all the parts involved.

## Work smart

Start with the decision. Before speeding up a job, ask how much of it the
decision calls for. Keep what you learn in a form that can answer the next
question. When a previous run already shows which tests reached the changed
code, use that evidence to [choose what to run again](selection-safety.md).

## Know where your job ends

Leave each answer with the tool that can establish it. The language server
knows the type of a symbol. The test runner knows whether a test passed.
We take responsibility for the relations we can establish, such as which
code a particular test ran.

## There is a time for everything

Keep enough detail to know where to look. Get finer detail when it can
change an answer. The
[source index](source-index.md) can point to the file where a name is declared.
When a question needs the structure of an expression inside it, parse the
file into a syntax tree on demand. We leave deeper stemming and
call-by-call tracing for questions that need that detail.

## Build tools you can put together again

Variance is a product assembled from tools it exposes through
[public APIs](../packages/sense#ask-one-stage-alone). Its test selector puts
several of those tools together, including the ones that read recorded
execution, follow imports and account for test setup. A code review that asks
which tests ran a line can call the stage that reads the record on its own.
We can assemble the tools again around the next question.
