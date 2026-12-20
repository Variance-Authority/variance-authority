// Cut from packages/core/src/attribute/subject-pieces.ts at 5c07d3e48 (after PR 2693): `sharedByNear` follows
// only each subject's rarest keys, the tenth it may miss and one more. Subjects that each hold a key of their own
// meet only themselves; a suite whose subjects share every key still takes time with its square.
const HOLDS = 0.9;

function sharedByNear(footprints, holders) {
  const near = new Map();
  const link = (subject, other, shared) => {
    const held = near.get(subject);
    if (held === undefined) near.set(subject, new Map([[other, shared]]));
    else held.set(other, shared);
  };
  const heldBy = (key) => holders.get(key) ?? [];
  for (const [subject, mine] of footprints) {
    const rarest = [...mine].sort((a, b) => heldBy(a).length - heldBy(b).length);
    const met = new Set([subject]);
    for (const key of rarest.slice(0, mine.size - Math.ceil(HOLDS * mine.size) + 1)) {
      for (const other of heldBy(key)) {
        if (met.has(other)) continue;
        met.add(other);
        const theirs = footprints.get(other);
        if (theirs === undefined || theirs.size < mine.size) continue;
        let shared = 0;
        for (const each of mine) if (theirs.has(each)) shared += 1;
        if (shared < (theirs.size === mine.size ? mine.size : HOLDS * mine.size)) continue;
        link(subject, other, shared);
        link(other, subject, shared);
      }
    }
  }
  return near;
}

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
  const near = sharedByNear(footprints, holders);
  const answers = new Map();
  for (const { subject } of subjects) {
    const mine = footprints.get(subject);
    const pieces = [];
    for (const [other] of near.get(subject) ?? new Map()) if (footprints.get(other).size < mine.size) pieces.push(other);
    answers.set(subject, pieces);
  }
  return answers;
}
