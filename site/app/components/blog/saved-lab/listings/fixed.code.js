export function createDraft(server) {
  let saving = false
  const draft = {
    text: '',
    saved: true,
    //:
    type(text) {
      draft.text = text //: type
      draft.saved = false //: type
    },
    async save() {
      if (saving) return
      saving = true
      try {
        const sent = draft.text
        await server.put(sent) //: put
        if (draft.text === sent) //: arrived
          draft.saved = true //: saved
      } finally {
        saving = false
      }
    },
    //:
  }
  return draft
}
