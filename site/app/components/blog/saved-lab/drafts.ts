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

/** Hears the name of each line, edge or handler as it runs. */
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

const draftGraph = (repaired: boolean) =>
  setup({
    types: {
      context: {} as { text: string; server: Server },
      input: {} as Server,
      events: {} as { type: "TYPE"; text: string } | { type: "SAVE" },
    },
    actors: {
      put: fromPromise(async ({ input }: { input: { text: string; server: Server } }) => {
        await input.server.put(input.text);
        return input.text;
      }),
    },
    guards: { sameText: ({ context }, sent: string) => context.text === sent },
  }).createMachine({
    context: ({ input: server }) => ({ text: "", server }),
    initial: "saved",
    states: {
      saved: {
        on: { TYPE: { target: "unsaved", actions: assign({ text: ({ event }) => event.text }) } },
      },
      unsaved: {
        on: { TYPE: { actions: assign({ text: ({ event }) => event.text }) }, SAVE: "saving" },
      },
      saving: {
        on: { TYPE: { actions: assign({ text: ({ event }) => event.text }) } },
        invoke: {
          src: "put",
          input: ({ context }) => context,
          onDone: repaired
            ? [
                { guard: { type: "sameText", params: ({ event }) => event.output }, target: "saved" },
                { target: "unsaved" },
              ]
            : "saved",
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
  /** `saving:done:saved`: where it starts, what happened and where it ends. */
  readonly id: string;
  readonly from: string;
  readonly to: string;
  readonly event: string;
  readonly guard?: string;
}

function edge({ source, target, guard }: Transition, type: string): Edge {
  const from = source.key;
  const to = target?.[0]?.key ?? from;
  const event = /^xstate\.(done|error)\./.exec(type)?.[1] ?? type;
  return { id: `${from}:${event}:${to}`, from, to, event, guard: (guard as { type: string } | undefined)?.type };
}

/** Every edge of the machine that `createDraft` runs, read from the machine itself. */
export function graphEdges(repaired: boolean): readonly Edge[] {
  return Object.values(draftGraph(repaired).states).flatMap((state) =>
    [...state.transitions].flatMap(([type, ways]) => ways.map((way) => edge(way, type))),
  );
}

function graphDraft({ server, repaired, ran, changed }: Setting): Draft {
  const actor = createActor(draftGraph(repaired), {
    input: server,
    inspect: (seen) => {
      if (seen.type !== "@xstate.microstep") return;
      for (const way of seen._transitions) ran(edge(way, seen.event.type).id);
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

/** What faste hands to a handler, as far as this form needs it. */
interface Tools {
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
  readonly run: (tools: Tools, text: string, server: Server) => void;
}

/** The handlers of the faste form. The figure draws this list, and `createDraft` runs it. */
export const handlers = (repaired: boolean): readonly Handler[] => [
  { id: "write", message: "type", phases: PHASES, does: "keep the text", run: ({ setState }, text) => setState({ text }) },
  { id: "type", message: "type", phases: ["saved"], does: "→ unsaved", run: ({ transitTo }) => transitTo("unsaved") },
  {
    id: "save", message: "save", phases: ["unsaved"], does: "send, → saving",
    run({ state, transitTo, trigger }, _, server) {
      const sent = state.text;
      transitTo("saving");
      server.put(sent).then(
        () => trigger("arrived", sent),
        () => trigger("failed"),
      );
    },
  },
  repaired
    ? {
        id: "arrived", message: "arrived", phases: ["saving"], does: "same text? → saved, or → unsaved",
        run: ({ state, transitTo }, sent) => transitTo(state.text === sent ? "saved" : "unsaved"),
      }
    : { id: "arrived", message: "arrived", phases: ["saving"], does: "→ saved", run: ({ transitTo }) => transitTo("saved") },
  { id: "failed", message: "failed", phases: ["saving"], does: "→ unsaved", run: ({ transitTo }) => transitTo("unsaved") },
];

function phasesDraft({ server, repaired, ran, changed }: Setting): Draft {
  const form = faste()
    .withPhases([...PHASES])
    .withMessages<Message>(["type", "save", "arrived", "failed"])
    .withState({ text: "" })
    .withMessageArguments<Record<Message, [text?: string]>>();
  for (const { id, message, phases, run } of handlers(repaired)) {
    form.on(message, [...phases], (tools, text = "") => {
      ran(`${id}:${tools.phase}`);
      run(tools, text, server);
    });
  }
  const machine = form.create().start("saved");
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
