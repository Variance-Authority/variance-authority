// Cut from packages/cli/src/commands/review-region.ts at 394f461db^1 (before PR 2678): `nearTests`.
// Each changed file reads the whole coverage record again: files × record.
function distanceToSource(record, file) {
  const distances = [];
  for (const line of record.split('\n')) {
    if (line === '') continue;
    const [test, source, bearing] = line.split(' ');
    if (source === file) distances.push({ test, bearing });
  }
  return distances;
}

export function nearTests(record, files) {
  const bearings = new Map();
  for (const file of files) {
    const distances = distanceToSource(record, file);
    bearings.set(file, new Set(distances.filter((one) => one.bearing === 'direct').map((one) => one.test)));
  }
  return bearings;
}
