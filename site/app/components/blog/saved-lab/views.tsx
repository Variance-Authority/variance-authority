import { useId } from "react";
import { Drawing, GREEN, IVORY, ORANGE, QUIET, WARM, Words } from "../parts";
import type { Phase } from "./drafts";
import { onItsWay, type Frame, type Moment, type Request } from "./lab";

interface InsideProps {
  readonly frame: Frame;
  readonly repaired: boolean;
}

interface Line {
  readonly code: string;
  /** The name the running form gives this line; a line without one is never lit. */
  readonly id?: string;
}

/** The code as the post lists it, a line for each step. `SavedLab.test.tsx` holds the two together. */
const TYPE: readonly Line[] = [
  { code: "type(text) {" },
  { code: "  draft.text = text", id: "write" },
  { code: "  draft.saved = false", id: "unsaved" },
  { code: "}," },
];
const FIRST: readonly Line[] = [
  ...TYPE,
  { code: "async save() {" },
  { code: "  await server.put(draft.text)", id: "put" },
  { code: "  draft.saved = true", id: "saved" },
  { code: "}" },
];
const REPAIRED: readonly Line[] = [
  ...TYPE,
  { code: "async save() {" },
  { code: "  if (saving) return", id: "busy" },
  { code: "  saving = true", id: "start" },
  { code: "  try {" },
  { code: "    const sent = draft.text", id: "sent" },
  { code: "    await server.put(sent)", id: "put" },
  { code: "    if (draft.text === sent)", id: "compare" },
  { code: "      draft.saved = true", id: "saved" },
  { code: "  } finally {" },
  { code: "    saving = false", id: "end" },
  { code: "  }" },
  { code: "}" },
];

/** The lines that ran last, and how many calls stand at the `await`. */
export function CodeInside({ frame, repaired }: InsideProps) {
  const waiting = onItsWay(frame).length;
  return (
    <ol className="saved-lab-code" aria-label="The code of the form">
      {(repaired ? REPAIRED : FIRST).map(({ code, id }, index) => {
        const lit = id !== undefined && frame.ran.includes(id);
        return (
          <li key={index} data-lit={lit || undefined} data-wrong={(lit && id === "saved" && frame.wrong) || undefined}>
            <code>{code}</code>
            {id === "put" && waiting > 0 && (
              <span>{waiting === 1 ? "waits here" : `${waiting} wait here`}</span>
            )}
          </li>
        );
      })}
    </ol>
  );
}

interface Edge {
  readonly ids: readonly string[];
  readonly path: string;
  readonly label: string;
  readonly at: readonly [number, number];
  readonly anchor?: "start" | "middle" | "end";
}

const STATES = [
  { name: "saved", x: 14, y: 40 },
  { name: "unsaved", x: 276, y: 40 },
  { name: "saving", x: 145, y: 186 },
];

const edges = (repaired: boolean): readonly Edge[] => [
  { ids: ["saved:TYPE:unsaved"], path: "M124 58 H270", label: "TYPE", at: [197, 50], anchor: "middle" },
  { ids: ["unsaved:TYPE:unsaved"], path: "M316 40 C306 10 356 10 346 35", label: "TYPE", at: [358, 22] },
  { ids: ["unsaved:SAVE:saving"], path: "M356 76 C356 160 330 204 261 204", label: "SAVE", at: [348, 166] },
  { ids: ["saving:TYPE:saving"], path: "M185 222 C175 252 225 252 215 227", label: "TYPE", at: [229, 246] },
  {
    ids: ["saving:done:saved"], path: "M166 186 L82 81",
    label: repaired ? "done [same text]" : "done", at: [138, 168], anchor: "end",
  },
  {
    ids: ["saving:done:unsaved", "saving:error:unsaved"], path: "M232 186 L304 81",
    label: repaired ? "done, or failed" : "failed", at: [252, 118], anchor: "end",
  },
];

/** The states and transitions of the XState machine, with the one it took last. */
export function GraphInside({ frame, repaired }: InsideProps) {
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
      {edges(repaired).map(({ ids, path, label, at: [x, y], anchor }) => {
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

const PHASES: readonly Phase[] = ["saved", "unsaved", "saving"];
interface Handler {
  readonly id: string;
  readonly message: string;
  readonly phases: readonly Phase[];
  readonly does: string;
}
const handlers = (repaired: boolean): readonly Handler[] => [
  { id: "write", message: "type", phases: PHASES, does: "keep the text" },
  { id: "type", message: "type", phases: ["saved"], does: "→ unsaved" },
  { id: "save", message: "save", phases: ["unsaved"], does: "send, → saving" },
  { id: "arrived", message: "arrived", phases: ["saving"], does: repaired ? "same text? → saved, or → unsaved" : "→ saved" },
  { id: "failed", message: "failed", phases: ["saving"], does: "→ unsaved" },
];

/** Which message each faste phase listens to, the phase it is in, and the handlers it called last. */
export function PhasesInside({ frame, repaired }: InsideProps) {
  return (
    <table className="saved-lab-phases" data-wrong={frame.wrong || undefined}>
      <caption className="sr-only">What each phase does with a message. The machine is in {frame.phase}.</caption>
      <thead>
        <tr>
          <th scope="col">message</th>
          {PHASES.map((phase) => (
            <th key={phase} scope="col" data-active={phase === frame.phase || undefined}>{phase}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {handlers(repaired).map(({ id, message, phases, does }) => (
          <tr key={id}>
            <th scope="row">{message}</th>
            {PHASES.map((phase) => (
              <td
                key={phase}
                data-active={phase === frame.phase || undefined}
                data-lit={frame.ran.includes(`${id}:${phase}`) || undefined}
              >
                {phases.includes(phase) ? does : ""}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const LEFT = 64;
const WIDTH = 330;
const SHOWN = 4500;

function cornerColour({ corner, wrong }: Moment): string {
  if (wrong) return ORANGE;
  return corner === "Saved" ? GREEN : WARM;
}

/** What you typed, what was on its way, and what the corner said, over the last few seconds. */
export function Timeline({ frame }: { readonly frame: Frame }) {
  const from = Math.max(0, frame.now - SHOWN);
  const x = (at: number) => LEFT + (Math.max(0, at - from) / SHOWN) * WIDTH;
  const seconds = [0, 1, 2, 3, 4, 5].map((second) => Math.ceil(from / 1000) + second);
  const row = (request: Request, index: number) => {
    const end = request.arrived ?? frame.now;
    if (end < from) return null;
    return (
      <g key={index}>
        <rect
          x={x(request.left)} y={32 + (index % 2) * 11} width={Math.max(3, x(end) - x(request.left))} height={9} rx={2}
          fill={request.arrived === undefined ? "none" : QUIET} stroke={IVORY} strokeWidth={1}
        />
      </g>
    );
  };
  return (
    <Drawing height={104} label="Over time: when you typed, when a save was on its way, and what the corner said">
      <Words x={0} y={20}>typing</Words>
      <Words x={0} y={47}>saves</Words>
      <Words x={0} y={76}>corner</Words>
      {frame.letters.filter((at) => at >= from).map((at, index) => (
        <line key={index} x1={x(at)} x2={x(at)} y1={10} y2={22} stroke={IVORY} strokeWidth={2} />
      ))}
      {frame.requests.map(row)}
      {frame.moments.map((moment, index) => {
        const end = frame.moments[index + 1]?.at ?? frame.now;
        if (end < from) return null;
        return (
          <rect
            key={index} x={x(moment.at)} y={64} width={x(end) - x(moment.at)} height={16}
            fill={cornerColour(moment)}
          />
        );
      })}
      <line x1={LEFT} x2={LEFT + WIDTH} y1={86} y2={86} stroke={WARM} strokeWidth={1} />
      {seconds.filter((second) => second * 1000 <= from + SHOWN).map((second) => (
        <Words key={second} x={x(second * 1000)} y={101} size={11} anchor={second === 0 ? "start" : "middle"}>{`${second} s`}</Words>
      ))}
    </Drawing>
  );
}
