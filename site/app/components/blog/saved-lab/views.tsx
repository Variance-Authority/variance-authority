import { useId } from "react";
import { Drawing, GREEN, IVORY, ORANGE, QUIET, WARM, Words } from "../parts";
import { graphEdges, handlers, PHASES, type Edge } from "./drafts";
import { onItsWay, type Frame, type Moment, type Request } from "./lab";

interface InsideProps {
  readonly frame: Frame;
  readonly repaired: boolean;
}

interface Line {
  readonly code: string;
  /** The name the running form gives this line; a line without one is never lit. */
  readonly id?: string;
  /** A save that is on its way waits at this line. */
  readonly waits?: true;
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
  { code: "  await server.put(draft.text)", id: "put", waits: true },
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
  { code: "    await server.put(sent)", id: "put", waits: true },
  { code: "    if (draft.text === sent)", id: "compare" },
  { code: "      draft.saved = true", id: "saved" },
  { code: "  } finally {" },
  { code: "    saving = false", id: "end" },
  { code: "  }" },
  { code: "}" },
];

/** The code of the page around the form, which decides when to save. */
const PAGE: readonly Line[] = [
  { code: "function saveSoon() {" },
  { code: "  clearTimeout(timer)", id: "wait" },
  { code: "  timer = setTimeout(() => {", id: "wait" },
  { code: "    if (draft.saved) return", id: "ask" },
  { code: "    draft.save()", id: "save" },
  { code: "    saveSoon()", id: "save" },
  { code: "  }, 500)" },
  { code: "}" },
];

const GUARD: readonly Line[] = [
  { code: "guards: {", id: "saving:done" },
  { code: "  sameText: ({ context, event }) =>", id: "saving:done" },
  { code: "    context.text === event.output,", id: "saving:done" },
  { code: "},", id: "saving:done" },
];
const graphCode = (done: readonly Line[]): readonly Line[] => [
  { code: "saved: {" },
  { code: "  on: { TYPE: {", id: "saved:TYPE" },
  { code: "    target: 'unsaved', actions: 'write',", id: "saved:TYPE" },
  { code: "  } },", id: "saved:TYPE" },
  { code: "}," },
  { code: "unsaved: {" },
  { code: "  on: {" },
  { code: "    TYPE: { actions: 'write' },", id: "unsaved:TYPE" },
  { code: "    SAVE: 'saving',", id: "unsaved:SAVE" },
  { code: "  }," },
  { code: "}," },
  { code: "saving: {" },
  { code: "  on: { TYPE: { actions: 'write' } },", id: "saving:TYPE" },
  { code: "  invoke: {" },
  { code: "    src: 'put',", waits: true },
  { code: "    input: ({ context }) => context.text," },
  ...done,
  { code: "    onError: 'unsaved',", id: "saving:error" },
  { code: "  }," },
  { code: "}," },
];
const GRAPH = {
  broken: graphCode([{ code: "    onDone: 'saved',", id: "saving:done" }]),
  fixed: [
    ...GUARD,
    ...graphCode([
      { code: "    onDone: [" },
      { code: "      { guard: 'sameText',", id: "saving:done:saved" },
      { code: "        target: 'saved' },", id: "saving:done:saved" },
      { code: "      { target: 'unsaved' },", id: "saving:done:unsaved" },
      { code: "    ]," },
    ]),
  ],
};

const phasesCode = (arrived: readonly string[]): readonly Line[] => [
  { code: ".on('type', (form, text) =>", id: "write" },
  { code: "  form.setState({ text }))", id: "write" },
  { code: ".on('type', ['saved'], (form) =>", id: "type" },
  { code: "  form.transitTo('unsaved'))", id: "type" },
  { code: ".on('save', ['unsaved'], (form) => {", id: "save" },
  { code: "  const sent = form.state.text", id: "save" },
  { code: "  form.transitTo('saving')", id: "save" },
  { code: "  server.put(sent).then(", id: "save", waits: true },
  { code: "    () => form.trigger('arrived', sent)," },
  { code: "    () => form.trigger('failed')," },
  { code: "  )" },
  { code: "})" },
  ...arrived.map((code) => ({ code, id: "arrived" })),
  { code: ".on('failed', ['saving'], (form) =>", id: "failed" },
  { code: "  form.transitTo('unsaved'))", id: "failed" },
];
const PHASES_CODE = {
  broken: phasesCode([".on('arrived', ['saving'], (form) =>", "  form.transitTo('saved'))"]),
  fixed: phasesCode([
    ".on('arrived', ['saving'], (form, sent) =>",
    "  form.transitTo(",
    "    form.state.text === sent",
    "      ? 'saved' : 'unsaved'))",
  ]),
};

interface ListingProps {
  readonly label: string;
  readonly lines: readonly Line[];
  /** The names of the lines that ran last. */
  readonly ran: readonly string[];
  /** The name of a line that shows the harm once the corner is wrong. */
  readonly wrong?: string;
  readonly notes?: Readonly<Record<string, string>>;
  /** How many saves are on their way. */
  readonly waiting?: number;
  /** The same code in the other version, and what became of a line that is not in it. */
  readonly other?: { readonly lines: readonly Line[]; readonly change: "added" | "removed" };
}

/** Which lines stand in the other version too, in the same order. Read from the end, where the versions agree. */
function shared(lines: readonly Line[], other: readonly Line[]) {
  const rest = other.map(({ code }) => code);
  return lines.map(({ code }) => code).reduceRight<number[]>((found, code, index) => {
    const at = rest.lastIndexOf(code);
    if (at < 0) return found;
    rest.length = at;
    return [...found, index];
  }, []);
}

function Listing({ label, lines, ran, wrong, notes = {}, waiting = 0, other }: ListingProps) {
  const same = other && shared(lines, other.lines);
  return (
    <ol className="saved-lab-code" aria-label={label}>
      {lines.map(({ code, id = "", waits }, index) => {
        const lit = ran.includes(id);
        const note = waits && waiting > 0 ? (waiting === 1 ? "waits here" : `${waiting} wait here`) : notes[id];
        return (
          <li
            key={index} data-lit={lit || undefined} data-wrong={(lit && id === wrong) || undefined}
            data-change={same && !same.includes(index) ? other.change : undefined}
          >
            <code>{code}</code>
            {note && <span>{note}</span>}
          </li>
        );
      })}
    </ol>
  );
}

interface FormListingProps extends InsideProps {
  readonly code: { readonly broken: readonly Line[]; readonly fixed: readonly Line[] };
  readonly wrong: string;
}

/** The code of the form in the version that runs, with the lines in which it differs from the other one. */
function FormListing({ frame, repaired, code, wrong }: FormListingProps) {
  return (
    <Listing
      label="The code of the form" lines={repaired ? code.fixed : code.broken} ran={frame.ran}
      wrong={frame.wrong ? wrong : undefined} waiting={onItsWay(frame).length}
      other={repaired ? { lines: code.broken, change: "added" } : { lines: code.fixed, change: "removed" }}
    />
  );
}

/** The lines that ran last in the page and in the form, and how many calls stand at the `await`. */
export function CodeInside({ frame, repaired }: InsideProps) {
  const nothingToSave = frame.page.includes("ask") && !frame.page.includes("save");
  return (
    <>
      <Listing
        label="The code of the page" lines={PAGE} ran={frame.page} wrong={frame.wrong ? "ask" : undefined}
        notes={nothingToSave ? { ask: "nothing to save" } : {}}
      />
      <FormListing frame={frame} repaired={repaired} code={{ broken: FIRST, fixed: REPAIRED }} wrong="saved" />
    </>
  );
}

/** The guard and the states of the XState machine, with the lines of the transition it took last. */
export function GraphCode({ frame, repaired }: InsideProps) {
  return <FormListing frame={frame} repaired={repaired} code={GRAPH} wrong="saving:done" />;
}

/** The handlers of the faste machine, with those it called last. */
export function PhasesCode({ frame, repaired }: InsideProps) {
  return <FormListing frame={frame} repaired={repaired} code={PHASES_CODE} wrong="arrived" />;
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

function edgeLabel({ event, guard }: Edge): string {
  const name = event === "error" ? "failed" : event;
  return guard ? `${name} [${guard}]` : name;
}

/** The edges of the machine, with those that share an arrow together. */
function arrows(repaired: boolean) {
  const all = graphEdges(repaired);
  return [...new Set(all.map(({ from, to }) => `${from}:${to}`))].map((ends) => {
    const edges = all.filter(({ from, to }) => `${from}:${to}` === ends);
    return { ...ARROWS[ends], ids: edges.map(({ id }) => id), label: edges.map(edgeLabel).join(", or ") };
  });
}

/** The states and transitions of the XState machine, with the one it took last. */
export function GraphMap({ frame, repaired }: InsideProps) {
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
      {arrows(repaired).map(({ ids, path, label, at: [x, y], anchor }) => {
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

/** Which message each faste phase listens to, the phase it is in, and the handlers it called last. */
export function PhasesMap({ frame, repaired }: InsideProps) {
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

function cornerColour({ phase, wrong }: Moment): string {
  if (wrong) return ORANGE;
  return phase === "saved" ? GREEN : WARM;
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
