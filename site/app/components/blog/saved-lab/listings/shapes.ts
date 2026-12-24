/** What the listings of the post hand back. Each one runs in its figure, and the figure shows its text. */
import type { AnyStateMachine } from "xstate";

export type Phase = "saved" | "unsaved" | "saving";

export interface Server {
  put(text: string): Promise<void>;
}

export interface PlainForm {
  readonly text: string;
  readonly saved: boolean;
  type(text: string): void;
  save(): Promise<void>;
}

/** The clock of the page; the figure stops it when the tab closes. */
export interface Clock {
  readonly setTimeout: (work: () => void, delay: number) => ReturnType<typeof setTimeout>;
  readonly clearTimeout: (timer: ReturnType<typeof setTimeout> | undefined) => void;
}

export type Message = "type" | "save" | "arrived" | "failed";

/** The machine as faste hands it to a handler, as far as this form needs it. */
export interface Form {
  readonly phase: Phase;
  readonly state: { readonly text: string };
  setState(state: { readonly text: string }): void;
  transitTo(phase: Phase): void;
  trigger(message: "arrived" | "failed", sent?: string): void;
}

/** One `.on` as faste keeps it; without phases it is heard in all of them. */
export interface Listener {
  readonly phases?: readonly Phase[] | null;
  callback: (form: Form, text: string) => void;
}

/** A running faste machine, as far as the figure needs it. */
export interface Machine {
  phase(): Phase;
  instance(): { readonly state: { readonly text: string } };
  put(message: Message, text?: string): unknown;
  observe(changed: () => void): () => void;
  destroy(): void;
  readonly handlers: { readonly handlers: Readonly<Record<Message, readonly Listener[]>> };
}

/** What each kind of listing exports. */
export interface CodeListing {
  createDraft(server: Server): PlainForm;
}
export interface GraphListing {
  createDraftMachine(server: Server): AnyStateMachine;
}
export interface PhasesListing {
  createDraftMachine(server: Server): Machine;
}
