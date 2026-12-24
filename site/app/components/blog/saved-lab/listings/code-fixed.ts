import type { PlainForm, Server } from "./shapes";

export function createForm(server: Server) {
  let saving = false;
  const draft: PlainForm = {
    text: "",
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
        await server.put(sent) //: put waits
        if (draft.text === sent) //: compare
          draft.saved = true //: saved
      } finally {
        saving = false //: end
      }
    }
    //:
  };
  return draft;
}
