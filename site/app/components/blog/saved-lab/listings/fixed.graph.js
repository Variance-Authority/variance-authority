import {
  assign, fromPromise, setup,
} from 'xstate'

const states = {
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
      src: 'put', //: put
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
}

export const createDraftMachine = (server) => {
  const write = assign({
    text: ({ event }) => event.text,
  })
  const put = fromPromise(
    async ({ input: sent }) => {
      await server.put(sent)
      return sent
    })

  return setup({
    actors: { put },
    actions: { write },
    //:
    guards: { //: saving:done
      sameText: ({ context, event }) => //: saving:done
        context.text === event.output, //: saving:done
    }, //: saving:done
    //:
  }).createMachine({
    context: { text: '' },
    initial: 'saved',
    states,
  })
}
