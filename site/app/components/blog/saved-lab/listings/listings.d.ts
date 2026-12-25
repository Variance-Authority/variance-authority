/** The listings are the post's own JavaScript, so their types stand here. */
declare module "*.code.js" {
  export const createDraft: import("./shapes").CodeListing["createDraft"];
}
declare module "*.graph.js" {
  export const createDraftMachine: import("./shapes").GraphListing["createDraftMachine"];
}
declare module "*.phases.js" {
  export const createDraftMachine: import("./shapes").PhasesListing["createDraftMachine"];
}
