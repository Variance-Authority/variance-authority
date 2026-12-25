export function createDraft(server) {
  const draft = {
    text: '',
    saved: true,
    //:
    type(text) {
      draft.text = text //: type
      draft.saved = false //: type
    },
    async save() {
      await server.put(draft.text) //: put
      draft.saved = true //: saved
    },
    //:
  }
  return draft
}
