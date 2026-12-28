# It's Friday #3: What a test loads

A test file can spend time loading code that none of its cases calls. The awkward part is finding the import responsible: the unused module may be several files away from the test itself. The development thread this week gives that problem a name and a path back to a concrete change.

*Retrospective edition. Development through 2026-10-09; written later from the linked public record.*

## Loaded is not the same as used

Consider a test that imports a helper. The helper imports a large client, but the test exercises only a small formatter. The client may still be loaded when the test file is evaluated. A list of test cases cannot by itself show which import caused that cost.

```text
test file → helper → large client
    └────→ formatter actually exercised by the cases
```

[PR #176](https://github.com/Variance-Authority/variance-authority/pull/176) describes a [`distill` report](../distill.md) that identifies modules loaded by a test file that none of its recorded cases ran. Where the report can assign a module to one unused import, it names that import. It lists shared modules and modules the import graph cannot reach in separate groups. That turns a broad observation into somewhere an engineer can look. It is still an observation about the recorded run: another test, input or execution may use the same module.

## Follow the import, then choose the remedy

[PR #185](https://github.com/Variance-Authority/variance-authority/pull/185) describes a file-level reading for Jest and Vitest. For modules it can place under an owning import, it distinguishes an import in the test from one in the subject or further away. Depending on where the import lives, removing it, narrowing it or providing a mock can be different possible responses.

The distinction is important because test cases inside one file do not each independently pay for a module's initial evaluation. The import graph, module loading and runner behaviour determine that cost. Rewriting an individual assertion may make no difference to what the file loads.

## The next experiment

The promising idea is to treat test performance as a dependency question as well as a timing question. A slow test can be slow because of work its assertions perform, but it can also inherit a large setup through an import nobody noticed. A useful next step is to change one import and measure the same file again, on the same machine and runner. The list of loaded modules suggests where to investigate; it does not by itself prove a particular time saving or say that a mock preserves the behaviour the test needs.
