# claude-context: what it sends to an embedding provider and vector database

claude-context gives a coding agent semantic search over your repository. To do
that it turns your code into vectors and stores them. This page follows one
function through the process, shows which services receive it, and explains how
to keep everything on your own machine.

Written in December 2026 from public sources. claude-context and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## One function, step by step

Suppose your repository contains `retryPayment` in `src/billing/retry.ts`.

| Step | Where it happens | What is there |
| --- | --- | --- |
| The file is split into chunks along its syntax | Your machine | The source text |
| Each chunk becomes a vector | The embedding provider | The source text, in a request |
| The chunk is stored | Milvus or Zilliz Cloud | The source text, its path and the vector |
| The agent asks "where do we retry failed charges?" | The provider, then the database | The question, then the matches |

[The project](https://github.com/zilliztech/claude-context) supports OpenAI,
VoyageAI, Gemini and Ollama for the vectors. Search combines them with keyword
ranking, so you can also search for an exact name. For that, and to return the
code it finds, the database [keeps the text of each
chunk](https://github.com/zilliztech/claude-context/blob/HEAD/packages/core/src/context.ts)
beside its vector.

This is what makes the search useful: the question says "charges" and the code
says "payment", and the vectors are close.

## Keep it local

Two settings decide who receives your code. Use **Ollama** as the provider, so
that a model on your machine makes the vectors, and run **Milvus** yourself
instead of using Zilliz Cloud. If you change only the first, your source
text is still stored in the cloud, not only the vectors.

Check the ignore patterns before the first index. A file that should not leave
your machine has to be excluded before it is embedded.

## Wait for the index before you trust an empty answer

`index_codebase` returns at once and continues [in the
background](https://github.com/zilliztech/claude-context/blob/HEAD/docs/dive-deep/asynchronous-indexing-workflow.md).
The agent can already call `search_code`, and it gets results from the part that
is ready. So "nothing found" in the first minutes can mean "not indexed yet".
Ask for `get_indexing_status` first. Later runs process only the files that
changed.

## Search without vectors

Variance Authority takes the other choice: it embeds nothing.
`variance index` parses the source on your machine, and a search compares your
words with declared names, comments on declarations and file names:

```bash
npm exec -- variance ask search --query "retry payment"
```

The agent has to [supply the synonyms](../orientation.md#what-variance-searches).
If "retry charge" finds nothing, it tries "retry payment", where a vector search
accepts the whole question. If the code uses a word that nobody guessed, and no comment
explains it, this search misses it and a semantic one may not.

What you get for that is an index with no account, no API key and no service to
run, and answers that name a declaration with its file and line. You can then
ask who imports it, or which recorded test ran it.

## Which search fits

Use claude-context when people ask in the language of the business and the code
uses other words, or when the repository is new to everybody. That is where
meaning helps most.

Use a search over names when your code is named well, or when a rule at work
forbids sending source to another service and you do not want to operate a
database and a model yourself.
