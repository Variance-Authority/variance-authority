import type { Clock, PlainForm } from "./shapes";

// The wait is the code the post is about: a page that saves once the typing pauses. The lab hands it the clock.
export function createPage(draft: Pick<PlainForm, "saved"> & { save(): void }, { setTimeout, clearTimeout }: Clock) {
  let timer: ReturnType<Clock["setTimeout"]> | undefined;
  //:
  function saveSoon() {
    clearTimeout(timer) //: wait
    timer = setTimeout(() => { //: wait
      if (draft.saved) return //: ask
      draft.save() //: save
      saveSoon() //: save
    }, 500)
  }
  //:
  return saveSoon;
}
