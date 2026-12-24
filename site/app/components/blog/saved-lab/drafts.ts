import { faste } from "faste";
import { assign, createActor, fromPromise, setup } from "xstate";
import * as brokenCode from "./listings/code-broken";
import * as fixedCode from "./listings/code-fixed";
import * as brokenGraph from "./listings/graph-broken";
import * as fixedGraph from "./listings/graph-fixed";
import * as brokenPhases from "./listings/phases-broken";
import * as fixedPhases from "./listings/phases-fixed";
import type { Machine, Message, Phase, Run, Server } from "./listings/shapes";

/** Which way the form is written: plain code, an XState graph, or faste phases. */
export type Kind = "code" | "graph" | "phases";

/** The form of the post, whichever way it is written. */
export interface Draft {
  type(text: string): void;
  save(): void;
  read(): { readonly text: string; readonly phase: Phase };
  stop(): void;
}

/** Hears the names of the lines, edges or handlers that ran. */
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

function codeDraft({ server, repaired, ran, changed }: Setting): Draft {
  let left = false;
  const draft = (repaired ? fixedCode : brokenCode).createForm({
    put(sent) {
      left = true;
      ran("start", "sent", "put");
      return server.put(sent);
    },
  });

  return {
    type(text) {
      draft.type(text);
      ran("write", "unsaved");
    },
    save() {
      left = false;
      ran("busy");
      const ended = draft.save();
      if (!left) return;
      void ended.then(() => {
        ran("compare", ...(draft.saved ? ["saved"] : []), "end");
        changed();
      });
    },
    read: () => ({ text: draft.text, phase: draft.saved ? "saved" : "unsaved" }),
    stop: () => {},
  };
}

type Typed = { type: "TYPE"; text: string };

/** For whoever only looks at a machine and never saves. */
const NO_SERVER: Server = { put: () => Promise.resolve() };

function draftGraph(repaired: boolean, server = NO_SERVER) {
  const { guards, states } = repaired ? fixedGraph.graph : brokenGraph.graph;
  return setup({
    types: { context: {} as { text: string }, events: {} as Typed | { type: "SAVE" } },
    actors: {
      put: fromPromise(async ({ input: sent }: { input: string }) => {
        await server.put(sent);
        return sent;
      }),
    },
    actions: { write: assign({ text: ({ event }) => (event as Typed).text }) },
    guards: guards as {},
  }).createMachine({ context: { text: "" }, initial: "saved", states: states as {} });
}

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
      return { text: context.text, phase: value as Phase };
    },
    stop: () => void actor.stop(),
  };
}

export const PHASES: readonly Phase[] = ["saved", "unsaved", "saving"];

/** A row of the timetable: who listens to a message, and in which phases. */
export interface Handler {
  readonly id: string;
  readonly message: Message;
  readonly phases: readonly Phase[];
  readonly run: Run;
}

/** The handlers of the faste form, as its listing adds them. The figure draws this list, and `createDraft` runs it. */
export function handlers(repaired: boolean, server = NO_SERVER): readonly Handler[] {
  const found: Handler[] = [];
  const machine: Machine = {
    on(message: Message, where: readonly Phase[] | Run, run?: Run) {
      found.push(
        typeof where === "function"
          ? { id: "write", message, phases: PHASES, run: where }
          : { id: message, message, phases: where, run: run! },
      );
      return machine;
    },
  };
  (repaired ? fixedPhases : brokenPhases).listen(machine, server);
  return found;
}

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
