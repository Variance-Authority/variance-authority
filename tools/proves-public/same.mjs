// node same.mjs <before dir> <after dir> : each (test, break) pair both builds judged, compared as stopped, passed or hung.
import { readdirSync, readFileSync } from 'node:fs'; import { join } from 'node:path';
const [before, after] = process.argv.slice(2);
const AS = { survived: 'passed', hung: 'hung', proven: 'stopped', noticed: 'stopped', failed: 'stopped', unnamed: 'stopped' };
const read = (f) => { const a = JSON.parse(readFileSync(f, 'utf8')), m = new Map(), other = {}; for (const r of a.regions ?? []) for (const [t, v] of Object.entries(r.verdicts)) { if (AS[v]) m.set([r.file, r.line, r.end, r.fn, r.kind, r.operator, JSON.stringify(r.change ?? null), t].join('|'), AS[v]); else other[v] = (other[v] ?? 0) + 1; } return { m, other, pastCap: a.pastCap, seconds: a.seconds, refused: a.refused }; };
for (const f of readdirSync(before).filter((n) => n.endsWith('.json'))) {
  const b = read(join(before, f)), a = read(join(after, f)), differ = []; let both = 0;
  for (const [k, v] of b.m) if (a.m.has(k)) { both++; if (a.m.get(k) !== v) differ.push(`${k}: ${v} -> ${a.m.get(k)}`); }
  console.log(JSON.stringify({ f, refused: b.refused, seconds: [b.seconds, a.seconds], pastCap: [b.pastCap, a.pastCap], judged: [b.m.size, a.m.size], notJudged: [b.other, a.other], both, differ: differ.length, differences: differ.slice(0, 40) }));
}
