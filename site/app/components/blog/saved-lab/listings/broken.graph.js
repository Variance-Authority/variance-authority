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
      onDone: 'saved', //: saving:xstate.done.actor.put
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
  }).createMachine({
    context: { text: '' },
    initial: 'saved',
    states,
  })
}
