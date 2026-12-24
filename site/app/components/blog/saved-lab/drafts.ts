import { createActor, type AnyStateMachine } from "xstate";
import { createDraft as brokenCode } from "./listings/broken.code.js";
import { createDraftMachine as brokenGraph } from "./listings/broken.graph.js";
import { createDraftMachine as brokenPhases } from "./listings/broken.phases.js";
import { createDraft as fixedCode } from "./listings/fixed.code.js";
import { createDraftMachine as fixedGraph } from "./listings/fixed.graph.js";
import { createDraftMachine as fixedPhases } from "./listings/fixed.phases.js";
import type { Form, Listener, Message, Phase, Server } from "./listings/shapes";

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
  const draft = (repaired ? fixedCode : brokenCode)({
    put(sent) {
      left = true;
      ran("start", "sent");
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

/** For whoever only looks at a machine and never saves. */
const NO_SERVER: Server = { put: () => Promise.resolve() };

const draftGraph = (repaired: boolean, server = NO_SERVER): AnyStateMachine =>
  (repaired ? fixedGraph : brokenGraph)(server);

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

const draftPhases = (repaired: boolean, server: Server) => (repaired ? fixedPhases : brokenPhases)(server);

/** A row of the timetable: who listens to a message, in which phases, and what comes of it. */
export interface Handler {
  readonly id: string;
  readonly message: Message;
  readonly phases: readonly Phase[];
  readonly does: string;
}

/** The two texts a handler may be asked to tell apart: the one the form shows, and another. */
const TEXTS = ["same", "other"];

/** What a handler does to a form that shows the first text, in the words of the table. */
function outcome(listener: Listener, sent: string, seen: string[]): string {
  seen.length = 0;
  const form: Form = {
    phase: "saving",
    state: { text: TEXTS[0]! },
    setState: () => seen.push("write"),
    transitTo: (phase) => seen.push(`→ ${phase}`),
    trigger: () => {},
  };
  listener.callback(form, sent);
  return seen.join(", ");
}

const nameOf = (message: Message, { phases }: Listener) => (phases ? message : "write");

/** Every handler of the machine that `createDraft` runs, read from the machine itself. */
export function handlers(repaired: boolean): readonly Handler[] {
  const seen: string[] = [];
  const machine = draftPhases(repaired, {
    put() {
      seen.push("send");
      return new Promise(() => {});
    },
  });
  const found = Object.entries(machine.handlers.handlers).flatMap(([name, listeners]) =>
    listeners.map((listener) => {
      const message = name as Message;
      const outcomes = new Set(TEXTS.map((text) => outcome(listener, text, seen)));
      return {
        id: nameOf(message, listener), message, phases: listener.phases ?? PHASES, does: [...outcomes].join(", or "),
      };
    }),
  );
  machine.destroy();
  return found;
}

function phasesDraft({ server, repaired, ran, changed }: Setting): Draft {
  const machine = draftPhases(repaired, server);
  // Faste has no public way to hear which handler it calls, so each one is told to say so.
  for (const [message, listeners] of Object.entries(machine.handlers.handlers)) {
    for (const listener of listeners) {
      const { callback } = listener;
      const id = nameOf(message as Message, listener);
      listener.callback = (form, text) => {
        ran(id, `${id}:${form.phase}`);
        callback(form, text);
      };
    }
  }
  const unobserve = machine.observe(changed);

  return {
    type: (text) => void machine.put("type", text),
    save: () => void machine.put("save"),
    read: () => ({ text: machine.instance().state.text, phase: machine.phase() }),
    stop() {
      unobserve();
      machine.destroy();
    },
  };
}

const WAYS = { code: codeDraft, graph: graphDraft, phases: phasesDraft };

/** The form of the post, which also says when it calls the server. */
export function createDraft(kind: Kind, setting: Setting): Draft {
  const server: Server = {
    put(sent) {
      setting.ran("put");
      return setting.server.put(sent);
    },
  };
  return WAYS[kind]({ ...setting, server });
}
