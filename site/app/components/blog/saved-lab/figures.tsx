import type { ReactNode } from "react";
import { Panel } from "../parts";
import SavedLab from "./SavedLab";

/** The three running forms of "The corner says Saved", one for each way it is written. */
export const SAVED_FIGURES: Readonly<Record<string, ReactNode>> = {
  "saved-code": (
    <Panel caption="The page and the form in plain code. The lit lines ran last. A line with a minus goes away in the fix, and a line with a plus comes with it.">
      <SavedLab kind="code" latency={0} />
    </Panel>
  ),
  "saved-graph": (
    <Panel caption="The form in XState. The filled box is the state it is in. The bright arrow and the lit lines are the step it took last. A minus marks what the fix removes, and a plus what it adds.">
      <SavedLab kind="graph" latency={900} />
    </Panel>
  ),
  "saved-phases": (
    <Panel caption="The form in faste. The bright column is the phase it is in. The outlined cells and the lit lines are the handlers it called last. A minus marks what the fix removes, and a plus what it adds.">
      <SavedLab kind="phases" latency={900} />
    </Panel>
  ),
};
