/** What the listings of the post are written against. Each one runs in its figure, and the figure shows its text. */
export type Phase = "saved" | "unsaved" | "saving";

export interface Server {
  put(text: string): Promise<void>;
}

export interface PlainForm {
  text: string;
  saved: boolean;
  type(text: string): void;
  save(): Promise<void>;
}

/** The clock of the page; the figure stops it when the tab closes. */
export interface Clock {
  readonly setTimeout: (work: () => void, delay: number) => ReturnType<typeof setTimeout>;
  readonly clearTimeout: (timer: ReturnType<typeof setTimeout> | undefined) => void;
}

type Way = { readonly target: Phase; readonly guard?: "sameText" };
type On = Readonly<Record<string, Phase | { readonly target?: Phase; readonly actions: "write" }>>;

export interface Graph {
  readonly guards: {
    readonly sameText?: (now: { readonly context: { text: string }; readonly event: { readonly output: string } }) => boolean;
  };
  readonly states: {
    readonly saved: { readonly on: On };
    readonly unsaved: { readonly on: On };
    readonly saving: {
      readonly on: On;
      readonly invoke: {
        readonly src: "put";
        readonly input: (now: { readonly context: { text: string } }) => string;
        readonly onDone: Phase | readonly Way[];
        readonly onError: Phase;
      };
    };
  };
}

export type Message = "type" | "save" | "arrived" | "failed";

/** The machine as faste hands it to a handler, as far as this form needs it. */
export interface Form {
  readonly state: { readonly text: string };
  setState(state: { text: string }): void;
  transitTo(phase: Phase): void;
  trigger(message: "arrived" | "failed", sent?: string): void;
}
export type Run = (form: Form, text: string) => void;

export interface Machine {
  on(message: Message, run: Run): Machine;
  on(message: Message, phases: readonly Phase[], run: Run): Machine;
}
