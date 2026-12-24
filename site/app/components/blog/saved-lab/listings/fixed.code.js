export function createDraft(server) {
  let saving = false
  const draft = {
    text: '',
    saved: true,
    //:
    type(text) {
      draft.text = text //: write
      draft.saved = false //: unsaved
    },
    async save() {
      if (saving) return //: busy
      saving = true //: start
      try {
        const sent = draft.text //: sent
        await server.put(sent) //: put
        if (draft.text === sent) //: compare
          draft.saved = true //: saved
      } finally {
        saving = false //: end
      }
    },
    //:
  }
  return draft
}
