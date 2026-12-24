import type { Graph } from "./shapes";

export const graph: Graph = {
  guards: {},
  states: {
    //:
    saved: {
      on: { TYPE: { //: saved:TYPE
        target: 'unsaved', actions: 'write', //: saved:TYPE
      } }, //: saved:TYPE
    },
    unsaved: {
      on: {
        TYPE: { actions: 'write' }, //: unsaved:TYPE
        SAVE: 'saving', //: unsaved:SAVE
      },
    },
    saving: {
      on: { TYPE: { actions: 'write' } }, //: saving:TYPE
      invoke: {
        src: 'put', //: waits
        input: ({ context }) => context.text,
        onDone: 'saved', //: saving:done
        onError: 'unsaved', //: saving:error
      },
    },
    //:
  },
};
