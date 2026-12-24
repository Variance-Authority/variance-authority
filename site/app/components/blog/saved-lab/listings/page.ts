import type { Clock, PlainForm } from "./shapes";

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
