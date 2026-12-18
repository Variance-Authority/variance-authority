// Cut from packages/sense/src/test-selection/session.ts at 165d3102a (before #2730): `sessionsAgainst`.
// For every function of the checkout, `elsewhere` filters every block of the module (F × B), and `gone`
// asks every function of the checkout for every function a session ran (F × F). `sourceLines` and
// `lineOfStart`, which the verification marked, are linear and a binary search.
const sameRegion = (left, right) => left.kind === right.kind && left.name === right.name;

function sourceLines(text) {
  const starts = [0];
  for (let at = 0; at < text.length; at += 1) if (text[at] === '\n') starts.push(at + 1);
  return starts;
}

function lineOfStart(starts, offset) {
  let low = 0;
  let high = starts.length - 1;
  while (low < high) {
    const middle = (low + high + 1) >> 1;
    if (starts[middle] <= offset) low = middle;
    else high = middle - 1;
  }
  return low + 1;
}

export function sessionsAgainst(text, checkout, module, ran) {
  const starts = sourceLines(text);
  const functions = checkout.map((row) => {
    const its = module.blocks.filter((block) => sameRegion(block, row));
    const elsewhere = its.length > 0 && its.every((block) => block.digest !== row.digest);
    return { name: row.name, line: lineOfStart(starts, row.offset), elsewhere };
  });
  const gone = ran.filter((one) => !checkout.some((row) => sameRegion(row, one)));
  return { functions, gone };
}
