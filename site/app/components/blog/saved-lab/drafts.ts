import { faste } from "faste";
import { assign, createActor, fromPromise, setup } from "xstate";

/** Which way the form is written: plain code, an XState graph, or faste phases. */
export type Kind = "code" | "graph" | "phases";
export type Phase = "saved" | "unsaved" | "saving";

export interface Server {
  put(text: string): Promise<void>;
}

/** The form of the post, whichever way it is written. */
export interface Draft {
  type(text: string): void;
  save(): void;
  read(): { readonly text: string; readonly phase: Phase };
  stop(): void;
}

/** Hears the names of each line, edge or handler as it runs. */
type Ran = (...ids: readonly string[]) => void;

interface Setting {
  readonly server: Server;
  readonly repaired: boolean;
  readonly ran: Ran;
  /** Called whenever the form has changed by itself, because a save has ended. */
  readonly changed: () => void;
}

/** What the corner says in each phase. */
export const CORNERS: Readonly<Record<Phase, string>> = {
  saved: "Saved",
  unsaved: "Not saved",
  saving: "Saving…",
};

// Without the calls to `ran`, `type` and both ways to save are the code the figure shows. The tests compare them.
function codeDraft({ server, repaired, ran, changed }: Setting): Draft {
  const draft = { text: "", saved: true };
  let saving = false;

  const first = {
    async save() {
      ran("put");
      await server.put(draft.text);
      draft.saved = true;
      ran("saved");
    },
  };

  const second = {
    async save() {
      ran("busy");
      if (saving) return;
      ran("start");
      saving = true;
      try {
        ran("sent", "put");
        const sent = draft.text;
        await server.put(sent);
        ran("compare");
        if (draft.text === sent) {
          draft.saved = true;
          ran("saved");
        }
      } finally {
        saving = false;
        ran("end");
      }
    },
  };

  return {
    type(text) {
      ran("write", "unsaved");
      draft.text = text;
      draft.saved = false;
    },
    save: () => void (repaired ? second : first).save().then(changed),
    read: () => ({ text: draft.text, phase: draft.saved ? "saved" : "unsaved" }),
    stop: () => {},
  };
}

type Typed = { type: "TYPE"; text: string };
type Arrived = { output: string };

/** For whoever only looks at a machine and never saves. */
const NO_SERVER: Server = { put: () => Promise.resolve() };

// The guard and the states are the code the figure shows, and so are the handlers below. The tests compare them.
const draftGraph = (repaired: boolean, server = NO_SERVER) =>
  setup({
    types: { context: {} as { text: string }, events: {} as Typed | { type: "SAVE" } },
    actors: {
      put: fromPromise(async ({ input: sent }: { input: string }) => {
        await server.put(sent);
        return sent;
      }),
    },
    actions: { write: assign({ text: ({ event }) => (event as Typed).text }) },
    guards: {
      sameText: ({ context, event }) =>
        context.text === (event as unknown as Arrived).output,
    },
  }).createMachine({
    context: { text: "" },
    initial: "saved",
    states: {
      saved: {
        on: { TYPE: { target: "unsaved", actions: "write" } },
      },
      unsaved: {
        on: { TYPE: { actions: "write" }, SAVE: "saving" },
      },
      saving: {
        on: { TYPE: { actions: "write" } },
        invoke: {
          src: "put",
          input: ({ context }) => context.text,
          onDone: repaired ? [{ guard: "sameText", target: "saved" }, { target: "unsaved" }] : "saved",
          onError: "unsaved",
        },
      },
    },
  });

/** What this form reads of a transition of XState. */
interface Transition {
  readonly source: { readonly key: string };
  readonly target?: readonly { readonly key: string }[];
  readonly guard?: unknown;
}

/** One way out of a state, as XState has it. */
export interface Edge {
  readonly id: string;
  /** What it answers to, whichever way it goes. */
  readonly answers: string;
  readonly from: string;
  readonly to: string;
  readonly event: string;
  readonly guard?: string;
}

function edge({ source, target, guard }: Transition, type: string): Edge {
  const from = source.key;
  const to = target?.[0]?.key ?? from;
  const event = /^xstate\.(done|error)\./.exec(type)?.[1] ?? type;
  return { id: `${from}:${event}:${to}`, answers: `${from}:${event}`, from, to, event, guard: guard as string | undefined };
}

/** Every edge of the machine that `createDraft` runs, read from the machine itself. */
export function graphEdges(repaired: boolean): readonly Edge[] {
  return Object.values(draftGraph(repaired).states).flatMap((state) =>
    [...state.transitions].flatMap(([type, ways]) => ways.map((way) => edge(way, type))),
  );
}

function graphDraft({ server, repaired, ran, changed }: Setting): Draft {
  const actor = createActor(draftGraph(repaired, server), {
    inspect: (seen) => {
      if (seen.type !== "@xstate.microstep") return;
      for (const way of seen._transitions) {
        const { id, answers } = edge(way, seen.event.type);
        ran(answers, id);
      }
    },
  }).start();
  actor.subscribe(changed);

  return {
    type: (text) => actor.send({ type: "TYPE", text }),
    save: () => actor.send({ type: "SAVE" }),
    read: () => {
      const { value, context } = actor.getSnapshot();
      return { text: context.text, phase: value };
    },
    stop: () => void actor.stop(),
  };
}

export const PHASES: readonly Phase[] = ["saved", "unsaved", "saving"];
type Message = "type" | "save" | "arrived" | "failed";

/** The machine as faste hands it to a handler, as far as this form needs it. */
interface Form {
  readonly state: { readonly text: string };
  setState(state: { text: string }): void;
  transitTo(phase: Phase): void;
  trigger(message: "arrived" | "failed", sent?: string): void;
}

/** A row of the timetable: who listens to a message, and in which phases. */
export interface Handler {
  readonly id: string;
  readonly message: Message;
  readonly phases: readonly Phase[];
  readonly does: string;
  readonly run: (form: Form, text: string) => void;
}

/** The handlers of the faste form. The figure draws this list, and `createDraft` runs it. */
export const handlers = (repaired: boolean, server = NO_SERVER): readonly Handler[] => [
  { id: "write", message: "type", phases: PHASES, does: "write", run: (form, text) => form.setState({ text }) },
  { id: "type", message: "type", phases: ["saved"], does: "→ unsaved", run: (form) => form.transitTo("unsaved") },
  {
    id: "save", message: "save", phases: ["unsaved"], does: "send, → saving",
    run: (form) => {
      const sent = form.state.text;
      form.transitTo("saving");
      server.put(sent).then(
        () => form.trigger("arrived", sent),
        () => form.trigger("failed"),
      );
    },
  },
  repaired
    ? {
        id: "arrived", message: "arrived", phases: ["saving"], does: "→ saved, or → unsaved",
        run: (form, sent) => form.transitTo(form.state.text === sent ? "saved" : "unsaved"),
      }
    : { id: "arrived", message: "arrived", phases: ["saving"], does: "→ saved", run: (form) => form.transitTo("saved") },
  { id: "failed", message: "failed", phases: ["saving"], does: "→ unsaved", run: (form) => form.transitTo("unsaved") },
];

function phasesDraft({ server, repaired, ran, changed }: Setting): Draft {
  const phases = faste()
    .withPhases([...PHASES])
    .withMessages<Message>(["type", "save", "arrived", "failed"])
    .withState({ text: "" })
    .withMessageArguments<Record<Message, [text?: string]>>();
  for (const { id, message, phases: where, run } of handlers(repaired, server)) {
    phases.on(message, [...where], (form, text = "") => {
      ran(id, `${id}:${form.phase}`);
      run(form, text);
    });
  }
  const machine = phases.create().start("saved");
  const unobserve = machine.observe(changed);

  return {
    type: (text) => void machine.put("type", text),
    save: () => void machine.put("save"),
    // The type of `phase()` also names the phases faste keeps for itself, which this machine never enters.
    read: () => ({ text: machine.instance().state.text, phase: machine.phase() as Phase }),
    stop() {
      unobserve();
      machine.destroy();
    },
  };
}

const WAYS = { code: codeDraft, graph: graphDraft, phases: phasesDraft };

export const createDraft = (kind: Kind, setting: Setting): Draft => WAYS[kind](setting);
