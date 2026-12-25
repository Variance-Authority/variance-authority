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

/** A running faste machine, as far as the figure needs it. */
export interface Machine {
  phase(): Phase;
  instance(): { readonly state: { readonly text: string } };
  put(message: "type" | "save", text?: string): unknown;
  observe(changed: (phase: Phase) => void): () => void;
  destroy(): void;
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
