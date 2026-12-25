import { createActor } from "xstate";
import { toDirectedGraph } from "xstate/graph";
import type { CodeListing, GraphListing, Phase, PhasesListing, Server } from "./listings/shapes";

/** The form of the post, whichever way it is written. */
export interface Draft {
  type(text: string): void;
  save(): void;
  read(): { readonly text: string; readonly phase: Phase };
  stop(): void;
}

/** Hears what the form was just seen to do, by the name its lines carry in the listing. */
type Ran = (...ids: readonly string[]) => void;

interface Setting {
  readonly server: Server;
  readonly ran: Ran;
  /** Called whenever the form has changed by itself, because a save has ended. */
  readonly changed: () => void;
}

/** Starts the form of one listing. */
export type OpenForm = (setting: Setting) => Draft;

/** The form of a listing, which also says when it calls the server and when the server answers. */
const telling = (open: OpenForm): OpenForm => (setting) => {
  const { server, ran } = setting;
  return open({
    ...setting,
    server: {
      put(sent) {
        ran("put");
        return server.put(sent).then(
          () => ran("arrived"),
          (error: unknown) => {
            ran("failed");
            throw error;
          },
        );
      },
    },
  });
};

/** What the corner says in each phase. */
export const CORNERS: Readonly<Record<Phase, string>> = {
  saved: "Saved",
  unsaved: "Not saved",
  saving: "Saving…",
};

export const codeForm = (write: CodeListing["createDraft"]) => telling(({ server, ran, changed }) => {
  let left = false;
  const draft = write({
    put(sent) {
      left = true;
      return server.put(sent);
    },
  });

  return {
    type(text) {
      draft.type(text);
      ran("type");
    },
    save() {
      left = false;
      const ended = draft.save();
      if (!left) return;
      void ended.then(() => {
        if (draft.saved) ran("saved");
        changed();
      });
    },
    read: () => ({ text: draft.text, phase: draft.saved ? "saved" : "unsaved" }),
    stop: () => {},
  };
});

/** For whoever only looks at a machine and never saves. */
const NO_SERVER: Server = { put: () => Promise.resolve() };

/** One way out of a state, as XState has it. */
export interface Edge {
  readonly id: string;
  readonly from: string;
  readonly to: string;
  readonly event: string;
  readonly guard?: string;
}

const step = (from: string, event: string, to: string) => `${from}:${event}:${to}`;

/** Every edge of the machine that the listing makes, read from the machine itself. */
export const graphEdges = (write: GraphListing["createDraftMachine"]): readonly Edge[] =>
  toDirectedGraph(write(NO_SERVER)).children.flatMap(({ edges }) =>
    edges.map(({ source, target, label, transition }) => ({
      id: step(source.key, label.text, target.key),
      from: source.key,
      to: target.key,
      event: label.text,
      guard: transition.guard as string | undefined,
    })),
  );

export const graphForm = (write: GraphListing["createDraftMachine"]) => telling(({ server, ran, changed }) => {
  const ways = new Set(graphEdges(write).map(({ id }) => id));
  const actor = createActor(write(server), {
    inspect(seen) {
      if (seen.type !== "@xstate.microstep") return;
      const { value } = seen.snapshot as unknown as { readonly value: string };
      const taken = step(state, seen.event.type, value);
      state = value;
      // An event that the state does not listen for is a step too, and it follows no edge.
      if (ways.has(taken)) ran(taken);
    },
  });
  let state = String(actor.getSnapshot().value);
  actor.start().subscribe(changed);

  return {
    type: (text) => actor.send({ type: "TYPE", text }),
    save: () => actor.send({ type: "SAVE" }),
    read: () => {
      const { value, context } = actor.getSnapshot();
      return { text: context.text, phase: value as Phase };
    },
    stop: () => void actor.stop(),
  };
});

export const PHASES: readonly Phase[] = ["saved", "unsaved", "saving"];

export const phasesForm = (write: PhasesListing["createDraftMachine"]) => telling(({ server, ran, changed }) => {
  const machine = write(server);
  let phase = machine.phase();
  const unobserve = machine.observe((next) => {
    ran(`${phase}:${next}`);
    phase = next;
    changed();
  });

  return {
    type(text) {
      ran("type");
      machine.put("type", text);
    },
    save: () => void machine.put("save"),
    read: () => ({ text: machine.instance().state.text, phase: machine.phase() }),
    stop() {
      unobserve();
      machine.destroy();
    },
  };
});
