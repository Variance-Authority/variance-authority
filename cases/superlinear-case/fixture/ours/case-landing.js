// Cut from packages/sense/src/test-selection/case-landing.ts at 165d3102a (before #2728): `landCases`.
// Each shard landed re-parses, re-spells and re-merges every case landed before it: shards × cases so far.
function lastCaseRunOf(spelled) {
  return spelled === '' ? [] : spelled.split('\n').map((line) => JSON.parse(line));
}

function spelledLast(cases) {
  return cases.map((one) => JSON.stringify(one)).join('\n');
}

function layCases(previous, shard) {
  const merged = new Map(lastCaseRunOf(previous).map((one) => [one.name, one]));
  for (const one of shard) merged.set(one.name, one);
  return spelledLast([...merged.values()]);
}

export function landCases(shards) {
  let record = '';
  for (const shard of shards) record = layCases(record, shard);
  return record;
}
