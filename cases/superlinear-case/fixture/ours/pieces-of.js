// Cut from packages/core/src/attribute/subject-pieces.ts at 5c07d3e48^1 (before PR 2693): `piecesOf`.
// Every subject counts what it shares with every holder of each of its keys: with n subjects that share
// their keys, n × n steps.
export function piecesOf(subjects) {
  const footprints = new Map();
  const holders = new Map();
  for (const { subject, keys } of subjects) {
    footprints.set(subject, new Set(keys));
    for (const key of keys) {
      const list = holders.get(key);
      if (list === undefined) holders.set(key, [subject]);
      else list.push(subject);
    }
  }
  const answers = new Map();
  for (const { subject } of subjects) {
    const mine = footprints.get(subject);
    const shared = new Map();
    for (const key of mine) {
      for (const other of holders.get(key) ?? []) {
        if (other !== subject) shared.set(other, (shared.get(other) ?? 0) + 1);
      }
    }
    const pieces = [];
    for (const [other, together] of shared) {
      const theirs = footprints.get(other).size;
      if (theirs < mine.size && together >= theirs) pieces.push(other);
    }
    answers.set(subject, pieces);
  }
  return answers;
}
