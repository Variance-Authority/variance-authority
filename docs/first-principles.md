# First principles

**The faster we can change software, the more we need to understand what we’re
changing.**

An agent can edit a codebase faster than anyone can read through it. Each edit
still leaves questions. Where does it belong? What will it affect? What actually
happened? Did it accomplish what we intended?

Answering those questions takes understanding. We build
[Variance Authority](README.md) to make that understanding practical. People and
agents should be able to investigate before acting, observe what the action did,
and follow what they still cannot explain. [What you can expect](what-to-expect.md)
says what that gives you in a project today, and where it stops.
[Our promises](promises.md) says what must be true of every answer, and how that
is checked.

## No magic, and not alone

A tool becomes part of how we think about our software. We need to be able to
understand what it did, where it looked and why it reached an answer. We should
be able to follow its reasoning, question its assumptions and see where its
knowledge ends. The action we ask for sets what the tool may do.

The software around it already has a life. It has a build, a runner, an editor,
services and ways for them to communicate. We meet those systems through the
interfaces they already use. What we learn must be able to travel through them.
That is how Variance can become useful inside someone else’s work.

## Keep the product in sight

A source graph, a test result and a screenshot each make something visible.
Each also leaves something out. A useful answer starts with choosing a view
that can reveal what we need to know.

Then we need to look across those views. The code names possible connections.
An execution takes a path through them. A person encounters the resulting
behaviour. Understanding grows when we can follow those relationships and
examine where the accounts disagree. The product people use gives those
observations their purpose.

## Work smart

Work that is not needed should not be run. This is about all work. A test is one
example, and so is a build, a check, a model run, a CI job, or an investigation
that somebody has already done. Each should happen because something gives it a
reason to, and anyone should be able to ask what the reason is. Before we make a
piece of work faster, we ask whether it has to happen at all.

The principle is wider than what we can do about it. Variance can answer which
tests, test jobs and recorded commands a change needs. Most of the other work
belongs to other tools and to the people who run them, and there our effect is
small or none. [What you can expect](what-to-expect.md) says where it stops.

The cost that matters is the work between a question and a decision. A command
can finish faster while the investigation still takes an afternoon. Read what is
already known. Use what a previous run established. Change the question when an
answer reveals a better one. Making an investigation cheap enough changes when
we can afford to do it. Something reserved for a failure can become part of
every edit.

Waiting is part of that cost, and we want people to wait less, whatever they are
waiting for. Caution makes people wait too. It can be a good reason to run
something, but when we add some, we should be able to say what it protects and
how much longer everyone waits for it.

## Let other tools be good at their jobs

Understanding a system involves answers that belong to different tools. Git
knows which files changed. The parser knows the syntax. The runner knows how
the test executes. We can ask each of them and build on the answer.

Taking responsibility for a question means taking responsibility for getting
it right as the world changes. We choose where our own work adds understanding,
and [work with the tools](extend-what-you-use.md) that already hold the rest.
That leaves more effort for the questions we are equipped to answer.

## There is a time for everything

We can find where to look before deciding how closely to look. A
[source index](source-index.md) gives an investigation a place to begin. Once
it points to a file, we can parse that file into an abstract syntax tree for
the question in front of us. Its expressions become available when we need to
inspect them.

The same choice applies to search and execution. Deeper word matching earns
its place when a question needs it. Recording every call earns its place when
we need to understand that execution. We can keep the broad view affordable
and obtain finer detail around the thing we have found.

## Small projects and large ones

We build for both, because both ask for the same two things: an overview, and a
way to focus. Nobody can read a large codebase whole, and one test in a small
project can still call hundreds of functions. So an answer should show the
whole at a size someone can take in, say what it left out, and let the person or
agent asking choose which part to open.

## Build tools we can assemble again

A question rarely arrives in the shape of a feature we planned. Variance is a
collection of tools assembled into a product, with
[public APIs](../packages/sense#ask-one-stage-alone) that let those tools be used
independently. A new task can use one part, combine several, or bring another
tool into the investigation. Variance can assemble itself around the task.

Each problem we solve leaves us better equipped for another. The source
relationships built to understand a change can help someone find their way
through an unfamiliar codebase. Knowing what ran can support both an
investigation and a decision about what to run next. We build on those
[adjacent possibilities](adjacent-possible.md), and expose what we build so the
next useful combination can be discovered.
