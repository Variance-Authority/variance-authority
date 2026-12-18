// Cut from packages/sense/src/test-selection/execution-set-columns.ts at 165d3102a: `setColumns` calls `named`
// once per column, and the later columns (blocks) are longer than the first (modules). Each call is linear in
// the column it is handed, so the work is linear in the record: bigger inputs per call, not accumulation.
function named(words, strings) {
  const out = [];
  for (let at = 0; at < words.length; at += 1) out.push(words[at] < strings ? words[at] : -1);
  return out;
}

export function setColumns(record) {
  const strings = record.strings;
  return {
    moduleFile: named(record.modules, strings),
    blockKind: named(record.blocks, strings),
    blockName: named(record.blocks, strings),
    blockPath: named(record.blocks, strings),
  };
}
