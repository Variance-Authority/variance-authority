import { faste } from "faste";
import { assign, createActor, fromPromise, setup } from "xstate";

/** Which way the form is written: plain code, an XState graph, or faste phases. */
export type Kind = "code" | "graph" | "phases";
export type Phase = "saved" | "unsaved" | "saving";
export type Corner = "Saved" | "Not saved" | "Saving…";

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
}

/** What the corner says in each phase. */
export const CORNERS: Readonly<Record<Phase, Corner>> = {
  saved: "Saved",
  unsaved: "Not saved",
  saving: "Saving…",
};

function codeDraft({ server, repaired, ran }: Setting): Draft {
  const draft = { text: "", saved: true };
  let saving = false;

  async function save() {
    ran("put");
    await server.put(draft.text);
    draft.saved = true;
    ran("saved");
  }

  async function repairedSave() {
    if (saving) {
      ran("busy");
      return;
    }
    saving = true;
    try {
      const sent = draft.text;
      ran("busy", "start", "sent", "put");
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
  }

  return {
    type(text) {
      draft.text = text;
      draft.saved = false;
      ran("write", "unsaved");
    },
    save: () => void (repaired ? repairedSave() : save()),
    read: () => ({ text: draft.text, phase: draft.saved ? "saved" : "unsaved" }),
    stop: () => {},
  };
}

const draftGraph = (server: Server, repaired: boolean) =>
  setup({
    types: {
      context: {} as { text: string },
      events: {} as { type: "TYPE"; text: string } | { type: "SAVE" },
    },
    actors: {
      put: fromPromise(async ({ input: sent }: { input: string }) => {
        await server.put(sent);
        return sent;
      }),
    },
  }).createMachine({
    context: { text: "" },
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
          input: ({ context }) => context.text,
          onDone: repaired
            ? [
                { guard: ({ context, event }) => context.text === event.output, target: "saved" },
                { target: "unsaved" },
              ]
            : "saved",
          onError: "unsaved",
        },
      },
    },
  });

/** `saving:done:saved`: the edge XState says it took, by where it starts, what happened and where it ends. */
function edgeName(event: string, from: string, to: string): string {
  if (event.startsWith("xstate.done")) return `${from}:done:${to}`;
  if (event.startsWith("xstate.error")) return `${from}:error:${to}`;
  return `${from}:${event}:${to}`;
}

function graphDraft({ server, repaired, ran }: Setting): Draft {
  const actor = createActor(draftGraph(server, repaired), {
    inspect: (seen) => {
      if (seen.type !== "@xstate.microstep") return;
      for (const { source, target } of seen._transitions) {
        ran(edgeName(seen.event.type, source.key, target?.[0]?.key ?? source.key));
      }
    },
  }).start();

  return {
    type: (text) => actor.send({ type: "TYPE", text }),
    save: () => actor.send({ type: "SAVE" }),
    read: () => {
      const { value, context } = actor.getSnapshot();
      return { text: context.text, phase: value };
    },
    stop: () => actor.stop(),
  };
}

function phasesDraft({ server, repaired, ran }: Setting): Draft {
  const machine = faste()
    .withPhases(["saved", "unsaved", "saving"])
    .withMessages(["type", "save", "arrived", "failed"])
    .withState({ text: "" })
    .withMessageArguments<{ type: [text: string]; save: []; arrived: [sent: string]; failed: [] }>()
    .on("type", ({ phase, setState }, text) => {
      ran(`write:${phase}`);
      setState({ text });
    })
    .on("type", ["saved"], ({ transitTo }) => {
      ran("type:saved");
      transitTo("unsaved");
    })
    .on("save", ["unsaved"], ({ state, transitTo, trigger }) => {
      ran("save:unsaved");
      const sent = state.text;
      transitTo("saving");
      server.put(sent).then(
        () => trigger("arrived", sent),
        () => trigger("failed"),
      );
    })
    .on("arrived", ["saving"], ({ state, transitTo }, sent) => {
      ran("arrived:saving");
      transitTo(!repaired || state.text === sent ? "saved" : "unsaved");
    })
    .on("failed", ["saving"], ({ transitTo }) => {
      ran("failed:saving");
      transitTo("unsaved");
    })
    .create()
    .start("saved");

  return {
    type: (text) => void machine.put("type", text),
    save: () => void machine.put("save"),
    // The type of `phase()` also names the phases faste keeps for itself, which this machine never enters.
    read: () => ({ text: machine.instance().state.text, phase: machine.phase() as Phase }),
    stop: () => void machine.destroy(),
  };
}

const WAYS = { code: codeDraft, graph: graphDraft, phases: phasesDraft };

export const createDraft = (kind: Kind, setting: Setting): Draft => WAYS[kind](setting);
