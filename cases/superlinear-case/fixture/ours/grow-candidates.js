// Cut from packages/sense/src/test-selection/grow-values.ts at 165d3102a (before #2731): `candidates`.
// Each `add` runs `out.findIndex`, and `out.find` runs for every literal: k² in one parameter's literals.
const classOf = (value) => (typeof value === 'number' ? `number ${value}` : typeof value);

export function candidates(handed, literals) {
  const out = [];
  const add = (kind, value, compared = false) => {
    if (handed.has(kind)) return;
    const at = out.findIndex((one) => one.class === kind);
    if (at === -1) out.push({ class: kind, value, compared });
    else if (compared && Object.is(out[at].value, value)) out[at] = { ...out[at], compared };
  };
  for (const value of literals) {
    const kind = classOf(value);
    const sampled = out.find((one) => one.class === kind);
    add(sampled !== undefined && !Object.is(sampled.value, value) ? String(value) : kind, value, true);
  }
  return out;
}
