import { useId } from "react";
import { Drawing, IVORY, ORANGE, QUIET, WARM, Words } from "../parts";
import { PHASES, type Edge } from "./drafts";
import { onItsWay, type Frame } from "./lab";
import { PAGE, type Line } from "./listings";

interface InsideProps {
  readonly frame: Frame;
}

interface ListingProps {
  readonly label: string;
  readonly lines: readonly Line[];
  /** What was done last. A line is lit when its name is one of these, or the beginning of one. */
  readonly ran: readonly string[];
  /** The name of a line that shows the harm once the corner is wrong. */
  readonly wrong?: string;
  readonly notes?: Readonly<Record<string, string>>;
}

function Listing({ label, lines, ran, wrong, notes = {} }: ListingProps) {
  return (
    <ol className="saved-lab-code" aria-label={label}>
      {lines.map(({ code, id = "", change }, index) => {
        const lit = id !== "" && ran.some((done) => done === id || done.startsWith(`${id}:`));
        const note = notes[id];
        return (
          <li
            key={index} data-lit={lit || undefined} data-wrong={(lit && id === wrong) || undefined}
            data-change={change}
          >
            <code>{code}</code>
            {note && <span>{note}</span>}
          </li>
        );
      })}
    </ol>
  );
}

interface CodeProps extends InsideProps {
  readonly lines: readonly Line[];
}

/** The code of the form, with the lines that ran last and how many calls wait for the server. */
export function FormCode({ frame, lines, wrong }: CodeProps & { readonly wrong: string }) {
  const waiting = onItsWay(frame).length;
  return (
    <Listing
      label="The code of the form" lines={lines} ran={frame.ran} wrong={frame.wrong ? wrong : undefined}
      notes={waiting > 0 ? { put: waiting === 1 ? "waits here" : `${waiting} wait here` } : {}}
    />
  );
}

/** The code of the page above the code of the form, for the form in plain code. */
export function CodeInside({ frame, lines }: CodeProps) {
  const nothingToSave = frame.page.includes("ask") && !frame.page.includes("save");
  return (
    <>
      <Listing
        label="The code of the page" lines={PAGE} ran={frame.page} wrong={frame.wrong ? "ask" : undefined}
        notes={nothingToSave ? { ask: "nothing to save" } : {}}
      />
      <FormCode frame={frame} lines={lines} wrong="saved" />
    </>
  );
}

const STATES = [
  { name: "saved", x: 14, y: 40 },
  { name: "unsaved", x: 276, y: 40 },
  { name: "saving", x: 145, y: 186 },
];

interface Arrow {
  readonly path: string;
  readonly at: readonly [number, number];
  readonly anchor?: "start" | "middle" | "end";
}

/** Where the arrow from one state to another is drawn. What it stands for comes from the machine. */
const ARROWS: Readonly<Record<string, Arrow>> = {
  "saved:unsaved": { path: "M124 58 H270", at: [197, 50], anchor: "middle" },
  "unsaved:unsaved": { path: "M316 40 C306 10 356 10 346 35", at: [358, 22] },
  "unsaved:saving": { path: "M356 76 C356 160 330 204 261 204", at: [354, 170] },
  "saving:saving": { path: "M185 222 C175 252 225 252 215 227", at: [229, 246] },
  "saving:saved": { path: "M166 186 L82 81", at: [138, 168], anchor: "end" },
  "saving:unsaved": { path: "M232 186 L304 81", at: [252, 118], anchor: "end" },
};

/** The names XState gives to the two answers of the `put` that the machine invokes, in shorter words. */
const ANSWERS: Readonly<Record<string, string>> = {
  "xstate.done.actor.put": "done",
  "xstate.error.actor.put": "failed",
};

function edgeLabel({ event, guard }: Edge): string {
  const name = ANSWERS[event] ?? event;
  return guard ? `${name} [${guard}]` : name;
}

/** The edges of the machine, with those that share an arrow together. */
function arrows(all: readonly Edge[]) {
  return [...new Set(all.map(({ from, to }) => `${from}:${to}`))].map((ends) => {
    const edges = all.filter(({ from, to }) => `${from}:${to}` === ends);
    return { ...ARROWS[ends], ids: edges.map(({ id }) => id), label: edges.map(edgeLabel).join(", or ") };
  });
}

/** The states and transitions of the XState machine, with the one it took last. */
export function GraphMap({ frame, edges }: InsideProps & { readonly edges: readonly Edge[] }) {
  const id = useId();
  const taken = frame.wrong ? ORANGE : IVORY;
  return (
    <Drawing height={256} label={`The state machine is in the state ${frame.phase}`}>
      <defs>
        {[["quiet", WARM], ["taken", taken]].map(([name, colour]) => (
          <marker
            key={name} id={`${id}-${name}`} viewBox="0 0 8 8" refX={4} refY={4}
            markerWidth={8} markerHeight={8} markerUnits="userSpaceOnUse" orient="auto"
          >
            <path d="M0 0 L8 4 L0 8 Z" fill={colour} />
          </marker>
        ))}
      </defs>
      {arrows(edges).map(({ ids, path, label, at: [x, y], anchor }) => {
        const lit = ids.some((name) => frame.ran.includes(name));
        return (
          <g key={path} data-lit={lit || undefined}>
            <path
              d={path} fill="none" stroke={lit ? taken : WARM} strokeWidth={lit ? 3 : 1.5}
              markerEnd={`url(#${id}-${lit ? "taken" : "quiet"})`}
            />
            <Words x={x} y={y} anchor={anchor} fill={lit ? taken : QUIET}>{label}</Words>
          </g>
        );
      })}
      {STATES.map(({ name, x, y }) => {
        const active = name === frame.phase;
        return (
          <g key={name} data-active={active || undefined}>
            <rect
              x={x} y={y} width={110} height={36} rx={6}
              fill={active ? taken : "#181b1d"} stroke={active ? taken : WARM} strokeWidth={active ? 3 : 1.5}
            />
            <Words x={x + 55} y={y + 23} anchor="middle" size={14} fill={active ? "#181b1d" : IVORY}>{name}</Words>
          </g>
        );
      })}
    </Drawing>
  );
}

/** The phases of the faste machine, with the one it is in. */
export function PhasesMap({ frame }: InsideProps) {
  return (
    <ol className="saved-lab-phases" aria-label={`The machine is in the phase ${frame.phase}`} data-wrong={frame.wrong || undefined}>
      {PHASES.map((phase) => (
        <li key={phase} data-active={phase === frame.phase || undefined}>{phase}</li>
      ))}
    </ol>
  );
}
