import type { ReactNode } from "react";
import { Codegraph, CodeSearch, Oracles, Stryker, TraceDecay } from "./code-figures";
import { Affected, Barrel, Shift, Testmon, Trace } from "./run-figures";

const FIGURES: Readonly<Record<string, { readonly drawing: ReactNode; readonly caption: string }>> = {
  codegraph: {
    drawing: <Codegraph />,
    caption: "The graph connects 160 test files to the method. In the recorded run, 68 of them ran it.",
  },
  tracedecay: {
    drawing: <TraceDecay />,
    caption: "Deleting the line changes what the record answers. The fact stays as it was until somebody rates or edits it.",
  },
  "code-search": {
    drawing: <CodeSearch />,
    caption: "A search that ranks words has little to rank when the question and the file share almost none.",
  },
  "tanstack-oracles": {
    drawing: <Oracles />,
    caption: "Each history passes the guard on the same side, so no law is ever checked on the other.",
  },
  "argos-chromatic": {
    drawing: <Shift />,
    caption: "The two edits a person sees, and three rows that only moved. The sizes are schematic.",
  },
  "affected-tests": {
    drawing: <Affected />,
    caption: "Each tool draws its box around the same line. Everything that depends on the box is affected.",
  },
  stryker: {
    drawing: <Stryker />,
    caption: "A mutation score describes the code that exists. The bug was a condition that did not.",
  },
  "pytest-testmon": {
    drawing: <Testmon />,
    caption: "testmon selects tests one by one. variance named two whole test files, with 118 tests, for the same edit.",
  },
  "vitest-changed": {
    drawing: <Barrel />,
    caption: "Through a barrel, a test that needs one module is connected to all of them.",
  },
  "playwright-trace": {
    drawing: <Trace />,
    caption: "The card, the markup and the URL are the same. The response is not.",
  },
};

/** The drawing a post opens with. A post without one opens with its text. */
export default function BlogFigure({ slug }: { slug: string }) {
  const figure = FIGURES[slug];
  if (!figure) return null;
  return (
    <figure className="doc-figure">
      <div>{figure.drawing}</div>
      <figcaption>{figure.caption}</figcaption>
    </figure>
  );
}
