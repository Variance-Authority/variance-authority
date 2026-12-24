import codeBroken from "./broken.code.js?raw";
import graphBroken from "./broken.graph.js?raw";
import phasesBroken from "./broken.phases.js?raw";
import codeFixed from "./fixed.code.js?raw";
import graphFixed from "./fixed.graph.js?raw";
import phasesFixed from "./fixed.phases.js?raw";
import page from "./page.ts?raw";

export interface Line {
  readonly code: string;
  /** The name the running form gives this line; a line without one is never lit. */
  readonly id?: string;
}

/** What a listing shows stands between two bare marks, and a mark at the end of a line names it. */
const MARK = "//:";

function shown(source: string): readonly Line[] {
  const parts = source.split(new RegExp(`^ *${MARK}\n`, "m")).filter((_, index) => index % 2 === 1);
  return parts.flatMap((part) => {
    const margin = part.search(/\S/);
    return part.trimEnd().split("\n").map((line) => {
      const [code, id] = line.slice(margin).split(` ${MARK} `);
      return { code: code!, id };
    });
  });
}

/** The code of the page around the form, which decides when to save. */
export const PAGE = shown(page);
export const CODE = { broken: shown(codeBroken), fixed: shown(codeFixed) };
export const GRAPH = { broken: shown(graphBroken), fixed: shown(graphFixed) };
export const PHASES_CODE = { broken: shown(phasesBroken), fixed: shown(phasesFixed) };
