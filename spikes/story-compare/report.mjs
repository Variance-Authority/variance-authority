// Scores the kept runs as PROTOCOL.md says. Usage: node report.mjs <out> <project> [--list]
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { compareCase, load, pairing } from './compare.mjs';

const [outRoot, project, list] = process.argv.slice(2);
const out = join(outRoot, project), pair = pairing(join(out, 'tables'));
const read = (path) => JSON.parse(readFileSync(path, 'utf8'));
const { [project]: picked } = read(new URL('./changes.json', import.meta.url));
// With STORY_SHALLOW set, every run is read from its shallow recording, `s-` before its name, and only B is to be read from the answer.
const shallow = Boolean(process.env.STORY_SHALLOW);
const story = (id) => load(join(out, shallow ? id.replace(/([^/]+)$/, 's-$1') : id, 'story'));
const ran = (id) => existsSync(join(out, id, 'run.json')) ? read(join(out, id, 'run.json')) : undefined;
const arms = { B: { shallow: true }, C: {} };
const bump = (o, k, n = 1) => { o[k] = (o[k] ?? 0) + n; };
const told = { project, twice: { B: {}, C: {} }, planted: { A: {}, B: {}, C: {} }, changes: [], size: { calls: [], bytes: [] }, partings: [] };

const twice = (a, b, again, third) => {
  for (const arm of ['B', 'C']) for (const [key, one] of a) {
    const tally = told.twice[arm];
    if (one.state === 'skip' || one.state === 'todo') continue;
    bump(tally, 'cases');
    const runs = [again, third].filter(Boolean).map((r) => r.get(key));
    const first = compareCase(one, b.get(key), [], pair, arms[arm]);
    if (first.answer === 'cannot tell') { bump(tally, `cannot tell: ${first.why}`); continue; }
    if (first.answer === 'parted') bump(tally, 'after 0 repeats');
    // Only a case whose repeat could be compared counts after one; the base side has none.
    if (runs.length > 0) { const once = compareCase(one, b.get(key), runs.slice(0, 1), pair, arms[arm]); bump(tally, once.answer === 'cannot tell' ? `repeat, cannot tell: ${once.why}` : 'cases with a repeat'); if (once.answer === 'parted') { bump(tally, 'after 1 repeat'); if (arm === 'C') told.partings.push({ kind: 'false', case: key, ...once }); } }
    if (runs.length > 1 && compareCase(one, b.get(key), runs, pair, arms[arm]).answer === 'parted') bump(tally, 'after 2 repeats');
  }
};

for (const kind of ['real', 'refactor']) for (const { sha } of picked[kind]) {
  const id = sha.slice(0, 9);
  if (!existsSync(join(out, id, 'served/run.json'))) continue;
  const [h1, b1, h2, b2, h3] = ['head1', 'base1', 'head2', 'base2', 'head3'].map((r) => story(`${id}/${r}`));
  for (const one of h1.values()) { told.size.calls.push(one.calls); told.size.bytes.push(one.bytes ?? 0); }
  twice(h1, h3, h2);
  twice(b1, b2);
  const row = { id, kind, unread: ran(`${id}/base1`).unread, times: Object.fromEntries(['plain', 'served', 'shallow', 'head1', 'base1'].map((r) => [r, [ran(`${id}/${r}`).ms, Number(ran(`${id}/${r}`).load.toFixed(1))]])) };
  for (const arm of ['B', 'C']) {
    const tally = {}, firsts = new Map();
    for (const [key, one] of h1) {
      if (one.state === 'skip' || one.state === 'todo') continue;
      const a = compareCase(one, b1.get(key), [h2.get(key)], pair, arms[arm]);
      bump(tally, a.answer === 'cannot tell' ? `cannot tell: ${a.why}` : `${a.answer}, ${a.reaction}`);
      if (a.answer === 'parted') { const at = `${a.first.call} ${a.first.fields}`; if (!firsts.has(at)) firsts.set(at, { cases: 0, reached: 0, example: key, first: a.first }); firsts.get(at).cases += 1; if (a.first.reached) firsts.get(at).reached += 1; }
    }
    row[arm] = { ...tally, 'distinct firsts': firsts.size };
    for (const [at, v] of firsts) told.partings.push({ kind, arm, id, at, ...v });
  }
  if (!shallow && existsSync(join(out, id, 'new-head2/run.json'))) {
    const [n1, nb, n2] = ['new-head1', 'new-base1', 'new-head2'].map((r) => story(`${id}/${r}`));
    const caught = { red: 0, B: 0, C: 0, unsaid: [] };
    for (const [key, one] of n1) if (one.state === 'pass' && nb.get(key)?.state === 'fail') {
      caught.red += 1;
      for (const arm of ['B', 'C']) { const a = compareCase(one, nb.get(key), [n2.get(key)], pair, arms[arm]); if (a.answer === 'parted') caught[arm] += 1; else caught.unsaid.push(`${arm} ${a.answer} ${a.why ?? ''} ${key}`); }
    }
    row.changedTests = caught;
  }
  told.changes.push(row);
}

for (const id of readdirSync(out).filter((f) => f.startsWith('plant-') && !f.endsWith('.json'))) {
  const head = story(`${id}/head1`), again = story(`${id}/head2`);
  const todayAgain = existsSync(join(out, id, 'today-again.json')) ? read(join(out, id, 'today-again.json')) : {};
  for (const one of Object.values(todayAgain)) { bump(told.planted.A, 'same side, cases'); if (one.parted) bump(told.planted.A, 'same side, parted'); if (one.corrected?.parted) bump(told.planted.A, 'same side, parted, refs corrected'); }
  for (const plant of readdirSync(join(out, id)).filter((f) => /^plant\d+$/.test(f))) {
    const other = story(`${id}/${plant}`), ordinal = Number(plant.slice(5));
    const today = existsSync(join(out, id, `today-${plant}.json`)) ? read(join(out, id, `today-${plant}.json`)) : {};
    for (const [key, one] of head) {
      const there = other.get(key);
      if (one.state !== 'pass' || there?.state !== 'pass' || one.twice) continue;
      const truth = there.planted > 0 ? 'planted' : 'clean';
      for (const arm of ['A', 'B', 'C']) {
        const tally = told.planted[arm];
        bump(tally, truth);
        if (arm === 'A') { const a = today[key]; if (!a || a.missing) bump(tally, `${truth}, no answer`); else { if (a.parted) bump(tally, `${truth}, parted`); if (a.corrected.parted) bump(tally, `${truth}, parted, refs corrected`); else if (a.corrected.leftOut.length > 0) bump(tally, `${truth}, not parted with a file left out, refs corrected`); } continue; }
        const a = compareCase(one, there, [again.get(key)], pair, arms[arm]);
        if (a.answer === 'cannot tell') bump(tally, `${truth}, cannot tell`);
        if (a.answer !== 'parted') { if (truth === 'planted' && a.answer === 'same' && list) console.log('missed', arm, id, plant, key); continue; }
        bump(tally, `${truth}, parted`);
        const fn = pair([...new Set(one.texts.filter((t) => /^[0-9a-f]{12}:\d+$/.test(t)).map((t) => t.slice(0, 12)))], []);
        const named = one.texts.filter((t) => t.endsWith(`:${ordinal}`) && /^[0-9a-f]{12}:/.test(t)).map((t) => fn.label(t)).filter((l) => l.replace(/[^\w]+/g, '_').startsWith(id.slice(6)));
        if (truth === 'planted') bump(tally, named.includes(a.first.call) ? 'first is the planted call' : 'first is another call');
        if (truth === 'clean' && list) console.log('false', arm, id, plant, key, a.first.call, a.first.fields);
      }
    }
  }
}
const q = (list, p) => [...list].sort((a, b) => a - b)[Math.floor((list.length - 1) * p)];
told.size = Object.fromEntries(Object.entries(told.size).map(([k, l]) => [k, l.length ? { median: Math.round(q(l, 0.5)), p90: Math.round(q(l, 0.9)), max: Math.round(q(l, 1)) } : {}]));
writeFileSync(join(outRoot, `${project}${shallow ? "-shallow" : ""}.json`), JSON.stringify(told, null, 1));
const { partings: _partings, ...shown } = told;
console.log(JSON.stringify(shown, null, 1));
