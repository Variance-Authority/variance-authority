import codeBroken from "./code-broken.ts?raw";
import codeFixed from "./code-fixed.ts?raw";
import graphBroken from "./graph-broken.ts?raw";
import graphFixed from "./graph-fixed.ts?raw";
import page from "./page.ts?raw";
import phasesBroken from "./phases-broken.ts?raw";
import phasesFixed from "./phases-fixed.ts?raw";

export interface Line {
  readonly code: string;
  /** The name the running form gives this line; a line without one is never lit. */
  readonly id?: string;
  /** A save that is on its way waits at this line. */
  readonly waits: boolean;
}

/** What a listing shows stands between two bare marks, and a mark at the end of a line says what lights it. */
const MARK = "//:";

function shown(source: string): readonly Line[] {
  const parts = source.split(new RegExp(`^ *${MARK}\n`, "m")).filter((_, index) => index % 2 === 1);
  return parts.flatMap((part) => {
    const margin = part.search(/\S/);
    return part.trimEnd().split("\n").map((line) => {
      const [code, marks = ""] = line.slice(margin).split(` ${MARK} `);
      const names = marks.split(" ");
      return { code: code!, id: names.find((name) => name && name !== "waits"), waits: names.includes("waits") };
    });
  });
}

/** The code of the page around the form, which decides when to save. */
export const PAGE = shown(page);
export const CODE = { broken: shown(codeBroken), fixed: shown(codeFixed) };
export const GRAPH = { broken: shown(graphBroken), fixed: shown(graphFixed) };
export const PHASES_CODE = { broken: shown(phasesBroken), fixed: shown(phasesFixed) };
