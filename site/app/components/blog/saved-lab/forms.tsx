import type { ReactNode } from "react";
import { codeForm, graphEdges, graphForm, handlers, phasesForm, type OpenForm } from "./drafts";
import type { Frame } from "./lab";
import { createDraft as brokenCode } from "./listings/broken.code.js";
import { createDraftMachine as brokenGraph } from "./listings/broken.graph.js";
import { createDraftMachine as brokenPhases } from "./listings/broken.phases.js";
import { createDraft as fixedCode } from "./listings/fixed.code.js";
import { createDraftMachine as fixedGraph } from "./listings/fixed.graph.js";
import { createDraftMachine as fixedPhases } from "./listings/fixed.phases.js";
import { CODE, GRAPH, PHASES_CODE, type Line } from "./listings";
import type { CodeListing, GraphListing, PhasesListing } from "./listings/shapes";
import { CodeInside, FormCode, GraphMap, PhasesMap } from "./views";

/** Which way the form is written: plain code, an XState graph, or faste phases. */
export type Kind = "code" | "graph" | "phases";

/** One listing of the post: the form it runs, and how the figure shows its inside. */
export interface Version {
  readonly name: string;
  readonly open: OpenForm;
  readonly code: (frame: Frame) => ReactNode;
  /** What the machine can do in each state, for a form that is a machine. */
  readonly map?: (frame: Frame) => ReactNode;
}

const code = (name: string, write: CodeListing["createDraft"], lines: readonly Line[]): Version => ({
  name,
  open: codeForm(write),
  code: (frame) => <CodeInside frame={frame} lines={lines} />,
});

function graph(name: string, write: GraphListing["createDraftMachine"], lines: readonly Line[]): Version {
  const edges = graphEdges(write);
  return {
    name,
    open: graphForm(write),
    code: (frame) => <FormCode frame={frame} lines={lines} wrong="saving:done" />,
    map: (frame) => <GraphMap frame={frame} edges={edges} />,
  };
}

function phases(name: string, write: PhasesListing["createDraftMachine"], lines: readonly Line[]): Version {
  const table = handlers(write);
  return {
    name,
    open: phasesForm(write),
    code: (frame) => <FormCode frame={frame} lines={lines} wrong="arrived" />,
    map: (frame) => <PhasesMap frame={frame} table={table} />,
  };
}

/** The listings of the post, the one that loses text before the one that keeps it. */
export const FORMS: Readonly<Record<Kind, readonly [Version, Version]>> = {
  code: [code("broken", brokenCode, CODE.broken), code("fixed", fixedCode, CODE.fixed)],
  graph: [graph("broken", brokenGraph, GRAPH.broken), graph("fixed", fixedGraph, GRAPH.fixed)],
  phases: [phases("broken", brokenPhases, PHASES_CODE.broken), phases("fixed", fixedPhases, PHASES_CODE.fixed)],
};
