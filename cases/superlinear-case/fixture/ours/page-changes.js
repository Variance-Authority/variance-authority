// Cut from packages/sense/src/story/changes.ts at 165d3102a: `pageChanges` scans the lines it is handed once.
// The tests choose both how often they call it and how long a page they hand it.
export function pageChanges(lines) {
  let changed = 0;
  for (const line of lines) if (line.startsWith('+') || line.startsWith('-')) changed += 1;
  return changed;
}
