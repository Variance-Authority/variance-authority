// The smaller design, modelled on the kept call trees: a line for each returned primitive and each throw, compared as a story's lines are, as a set.
// Usage: node lines.mjs <out> <project> [--anonymous]
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { load, pairing } from './compare.mjs';

const [outRoot, project, anonymous] = process.argv.slice(2);
const out = join(outRoot, project), pair = pairing(join(out, 'tables'));
const names = pair([], []);
const THREW = 1;
let calls = 0, noted = 0;
const PRIMITIVE = /^(?:"|-?\d|true$|false$|null$|undefined$|NaN$|-?Infinity$)/;

/** Every line of a case: `<name> returned <primitive>`, `<name> threw <error>`. An anonymous function has no name to say it by, so it is left out unless asked for. */
function lines(one) {
  const { texts, numbers } = one, said = new Set();
  let p = one.at[0];
  while (p < one.at[1]) {
    const f = texts[numbers[p++]], o = numbers[p++], v = numbers[p++], n = numbers[p++];
    p += n;
    if (numbers[p++] === 1) p += n;
    p += 1;
    calls += 1;
    if (v === -1) continue;
    const value = texts[v].replace(/#[0-9a-z]+~?$/, ''), name = names.label(f).split(/[ /]/).at(-1);
    if (name === '(anonymous)' && !anonymous) continue;
    if (o === THREW || PRIMITIVE.test(value)) noted += 1;
    if (o === THREW) said.add(`${name} threw ${value}`);
    else if (PRIMITIVE.test(value)) said.add(`${name} returned ${value}`);
  }
  return said;
}

/** Lines every reading of one side said and none of the other. */
function parted(heads, others) {
  const [h, o] = [heads.map(lines), others.map(lines)];
  const only = (mine, theirs) => [...mine[0]].filter((l) => mine.every((m) => m.has(l)) && theirs.every((t) => !t.has(l)));
  return [...only(h, o).map((l) => `head: ${l}`), ...only(o, h).map((l) => `other: ${l}`)];
}

const t = { planted: 0, A: 0, lines: 0, either: 0, 'lines, not A': 0, clean: 0, 'clean A': 0, 'clean lines': 0, 'clean either': 0 }, firsts = new Map();
for (const id of readdirSync(out).filter((f) => f.startsWith('plant-') && !f.endsWith('.json'))) {
  const story = (r) => load(join(out, id, r, 'story')), head = story('head1'), again = story('head2');
  for (const plant of readdirSync(join(out, id)).filter((f) => /^plant\d+$/.test(f))) {
    const today = JSON.parse(readFileSync(join(out, id, `today-${plant}.json`), 'utf8')), other = story(plant);
    for (const [key, one] of head) {
      const there = other.get(key);
      if (one.state !== 'pass' || there?.state !== 'pass' || one.twice) continue;
      const a = today[key]?.corrected?.parted === true, found = parted([one, again.get(key)], [there]), l = found.length > 0;
      if (there.planted > 0) { t.planted += 1; t.A += a; t.lines += l; t.either += a || l; t['lines, not A'] += l && !a; }
      else { t.clean += 1; t['clean A'] += a; t['clean lines'] += l; t['clean either'] += a || l; if (l) firsts.set(`${id} ${plant} ${found[0]}`, (firsts.get(`${id} ${plant} ${found[0]}`) ?? 0) + 1); }
    }
  }
}
console.log(t, { calls, noted });
for (const f of firsts) console.log('clean', ...f);
const changes = {};
for (const id of readdirSync(out).filter((f) => existsSync(join(out, f, 'served/run.json')))) {
  const story = (r) => load(join(out, id, r, 'story'));
  const [h1, h2, h3, b1, b2] = ['head1', 'head2', 'head3', 'base1', 'base2'].map(story);
  const row = { cases: 0, parted: 0, 'same side, 2 to 1': 0 }, seen = new Map();
  for (const [key, one] of h1) {
    const all = [one, h2.get(key), h3.get(key), b1.get(key), b2.get(key)];
    if (all.some((r) => r === undefined || r.twice || r.state !== 'pass')) continue;
    row.cases += 1;
    const found = parted(all.slice(0, 2), all.slice(3));
    if (found.length > 0) { row.parted += 1; seen.set(found[0], (seen.get(found[0]) ?? 0) + 1); }
    if (parted([all[0], all[1]], [all[2]]).length > 0) row['same side, 2 to 1'] += 1;
  }
  changes[id] = row;
  for (const s of [...seen].slice(0, 6)) console.log(id, ...s);
}
console.table(changes);
