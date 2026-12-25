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
      src: 'put', id: 'put', //: put
      input: ({ context }) => context.text,
      onDone: [
        { guard: 'sameText', //: saving:xstate.done.actor.put:saved
          target: 'saved' }, //: saving:xstate.done.actor.put:saved
        { target: 'unsaved' }, //: saving:xstate.done.actor.put:unsaved
      ],
      onError: 'unsaved', //: saving:xstate.error.actor.put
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
    guards: { //: saving:xstate.done.actor.put
      sameText: ({ context, event }) => //: saving:xstate.done.actor.put
        context.text === event.output }, //: saving:xstate.done.actor.put
    //:
  }).createMachine({
    context: { text: '' },
    initial: 'saved',
    states,
  })
}
