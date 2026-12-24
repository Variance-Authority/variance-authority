import type { ReactNode } from "react";
import SavedLab from "./SavedLab";

const Lab = ({ children, caption }: { readonly children: ReactNode; readonly caption: string }) => (
  <figure className="doc-figure doc-figure-panel">
    {children}
    <figcaption>{caption}</figcaption>
  </figure>
);

/** The three running forms of "The corner says Saved", one for each way it is written. */
export const SAVED_FIGURES: Readonly<Record<string, ReactNode>> = {
  "saved-code": (
    <Lab caption="The form in plain code. The lit lines ran last, and a save that is on its way waits at its await.">
      <SavedLab kind="code" latency={0} />
    </Lab>
  ),
  "saved-graph": (
    <Lab caption="The form in XState. The filled box is the state the machine is in, and the bright arrow is the transition it took last.">
      <SavedLab kind="graph" latency={900} />
    </Lab>
  ),
  "saved-phases": (
    <Lab caption="The form in faste. The bright column is the phase the machine is in, and the outlined cells are the handlers it called last.">
      <SavedLab kind="phases" latency={900} />
    </Lab>
  ),
};
