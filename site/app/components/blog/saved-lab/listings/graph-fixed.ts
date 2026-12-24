import type { Graph } from "./shapes";

export const graph: Graph = {
  //:
  guards: { //: saving:done
    sameText: ({ context, event }) => //: saving:done
      context.text === event.output, //: saving:done
  }, //: saving:done
  //:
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
        onDone: [
          { guard: 'sameText', //: saving:done:saved
            target: 'saved' }, //: saving:done:saved
          { target: 'unsaved' }, //: saving:done:unsaved
        ],
        onError: 'unsaved', //: saving:error
      },
    },
    //:
  },
};
