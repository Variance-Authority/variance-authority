import type { PlainForm, Server } from "./shapes";

export function createForm(server: Server) {
  const draft: PlainForm = {
    text: "",
    saved: true,
    //:
    type(text) {
      draft.text = text //: write
      draft.saved = false //: unsaved
    },
    async save() {
      await server.put(draft.text) //: put waits
      draft.saved = true //: saved
    }
    //:
  };
  return draft;
}
