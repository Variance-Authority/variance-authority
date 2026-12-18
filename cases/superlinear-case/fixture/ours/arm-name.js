// Cut from packages/sense/src/story/tree.ts at 165d3102a: `drawConstruct` calls `armName` once per arm, and
// `armName` is a lookup in a fixed table: a callee of constant cost, called more as the tree grows.
const ARMS = { if: 'then', else: 'else', case: 'case', catch: 'catch', finally: 'finally' };
function armName(kind) {
  return ARMS[kind] ?? kind;
}

export function drawConstruct(arms) {
  return arms.map((arm) => `${armName(arm.kind)} ${arm.line}`).join('\n');
}
