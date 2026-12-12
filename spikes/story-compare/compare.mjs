// Compares two recordings of one test command, case by case, as DESIGN.md says.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';

/** Every case of a run, by file and name; a name two cases share is left out and counted by the caller. */
export function load(folder) {
  const cases = new Map();
  for (const entry of existsSync(folder) ? readdirSync(folder) : []) {
    const bytes = readFileSync(join(folder, entry));
    const { file, texts, cases: told, numbers } = JSON.parse(gunzipSync(bytes));
    const total = numbers.length || 1;
    for (const one of told) {
      const key = `${file} > ${one.name}`;
      cases.set(key, cases.has(key) ? { ...one, key, twice: true } : { ...one, key, texts, numbers, bytes: (bytes.length * (one.at[1] - one.at[0])) / total });
    }
  }
  return cases;
}

const tableOf = (tables) => { const held = new Map(); return (hash) => { if (!held.has(hash)) held.set(hash, JSON.parse(readFileSync(join(tables, `${hash}.json`), 'utf8'))); return held.get(hash); }; };

/** The functions of text `to` that text `from`'s functions are, by ordinal. */
export function carried(from, to) {
  const dir = mkdtempSync(join(tmpdir(), 'story-diff-'));
  writeFileSync(join(dir, 'a'), from.source); writeFileSync(join(dir, 'b'), to.source);
  let out = '';
  try { out = execFileSync('git', ['diff', '--no-index', '--no-color', '-U0', join(dir, 'a'), join(dir, 'b')], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); } catch (error) { out = error.stdout; }
  const hunks = [...out.matchAll(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/gm)].map(([, a, n = '1', , m = '1']) => ({ a: Number(a), n: Number(n), m: Number(m) }));
  const at = new Map(to.functions.map((f) => [`${f.start}:${f.end}:${f.name}:${f.path}`, []]));
  to.functions.forEach((f) => at.get(`${f.start}:${f.end}:${f.name}:${f.path}`).push(f.k));
  const names = (side) => { const held = new Map(); side.functions.forEach((f) => { if (f.name) held.set(`${f.path}/${f.name}`, held.has(`${f.path}/${f.name}`) ? -1 : f.k); }); return held; };
  const [mine, theirs] = [names(from), names(to)];
  const map = new Map();
  for (const f of from.functions) {
    // An insertion (n = 0) sits after line `a`; it touches a function that spans it.
    const touched = hunks.some(({ a, n }) => (n === 0 ? f.start <= a && a < f.end : a <= f.end && a + n - 1 >= f.start));
    if (!touched) {
      const moved = hunks.filter(({ a, n }) => (n === 0 ? a < f.start : a + n - 1 < f.start)).reduce((sum, { n, m }) => sum + m - n, 0);
      const same = from.functions.filter((g) => g.start === f.start && g.end === f.end && g.name === f.name && g.path === f.path).map((g) => g.k);
      const there = at.get(`${f.start + moved}:${f.end + moved}:${f.name}:${f.path}`);
      if (there?.length === same.length) map.set(f.k, there[same.indexOf(f.k)]);
    } else if (f.name && mine.get(`${f.path}/${f.name}`) === f.k) {
      const there = theirs.get(`${f.path}/${f.name}`);
      if (there !== undefined && there !== -1) map.set(f.k, there);
    }
  }
  return map;
}

/** Names each side's callees by the first side's, where one is the other's. */
export function pairing(tables) {
  const table = tableOf(tables);
  const maps = new Map();
  return (headHashes, baseHashes) => {
    const byFile = new Map([...headHashes].map((hash) => [table(hash).file, hash]));
    const head = new Map(), base = new Map();
    const label = (hash, k) => { const t = table(hash), f = t.functions[k]; return `${t.file}:${f.start} ${f.path ? `${f.path}/` : ''}${f.name || '(anonymous)'}`; };
    return {
      label: (key) => { const [hash, k] = key.split(':'); return label(hash, Number(k)); },
      head(key) {
        if (head.has(key)) return head.get(key);
        const [hash, k] = key.split(':'); const file = table(hash).file;
        const other = [...baseHashes].find((each) => table(each).file === file);
        let name = key;
        if (other !== undefined && other !== hash) { const id = `${hash}>${other}`; if (!maps.has(id)) maps.set(id, carried(table(hash), table(other))); name = maps.get(id).has(Number(k)) ? key : undefined; }
        head.set(key, name); return name;
      },
      base(key) {
        if (base.has(key)) return base.get(key);
        const [hash, k] = key.split(':'); const mine = byFile.get(table(hash).file);
        let name = key;
        if (mine !== undefined && mine !== hash) { const id = `${mine}>${hash}`; if (!maps.has(id)) maps.set(id, carried(table(mine), table(hash))); name = undefined; for (const [h, b] of maps.get(id)) if (b === Number(k)) name = `${mine}:${h}`; }
        base.set(key, name); return name;
      },
    };
  };
}

/** The calls of a case as a tree, callees without a counterpart read as their caller's. `shallow` drops digests and arguments at exit. */
function tree(one, name, shallow, ids) {
  const { texts, numbers } = one;
  const spelled = new Map();
  const value = (at) => { if (at === -1) return ''; if (!spelled.has(at)) spelled.set(at, shallow ? texts[at].replace(/#[0-9a-z]+~?$/, '') : texts[at]); return spelled.get(at); };
  let p = one.at[0], clock = 0;
  const read = (into) => {
    const f = name(texts[numbers[p++]]), o = numbers[p++], v = numbers[p++], n = numbers[p++];
    const args = []; for (let i = 0; i < n; i += 1) args.push(value(numbers[p++]));
    const exits = []; if (numbers[p++] === 1) for (let i = 0; i < n; i += 1) exits.push(value(numbers[p++]));
    const kids = numbers[p++];
    const node = f === undefined ? undefined : { f, o, v: value(v), args, exits: shallow ? [] : exits, at: clock++, kids: new Map(), id: 0 };
    for (let i = 0; i < kids; i += 1) read(node ? node.kids : into);
    if (node) { seal(node, ids); if (!into.has(f)) into.set(f, []); into.get(f).push(node); }
  };
  const root = { f: '(case)', o: 0, v: '', args: [], exits: [], at: -1, kids: new Map(), id: 0 };
  while (p < one.at[1]) read(root.kids);
  seal(root, ids);
  return root;
}
function seal(node, ids) {
  const kids = [...node.kids].sort(([a], [b]) => (a < b ? -1 : 1)).map(([f, list]) => `${f}=${list.map((k) => k.id).join('.')}`).join(';');
  const text = `${node.f}|${node.o}|${node.v}|${node.args.join('\u0001')}|${node.exits.join('\u0001')}|${kids}`;
  let id = ids.get(text); if (id === undefined) { id = ids.size + 1; ids.set(text, id); }
  node.id = id;
}

/** Every parted call of two trees, first ones marked; a field in `noise` is passed over. */
function part(a, b, noise, skipAbsent) {
  const found = [];
  const walk = (x, y, caller, reached) => {
    if (x.id === y.id) return false;
    const own = [];
    const quiet = (field) => noise?.has(`${caller}>${x.f}|${field}`) === true;
    if (x.args.join('\u0001') !== y.args.join('\u0001') && !quiet('args')) own.push('args');
    if (x.o !== y.o || x.v !== y.v) { if (!quiet('outcome')) own.push('outcome'); }
    if ((noise === undefined || own.length === 0) && x.exits.join('\u0001') !== y.exits.join('\u0001') && !quiet('exits')) own.push('exits');
    const out = reached && (x.f === '(case)' || own.length > 0);
    let below = false;
    for (const f of new Set([...x.kids.keys(), ...y.kids.keys()])) {
      const left = x.kids.get(f) ?? [], right = y.kids.get(f) ?? [];
      const held = new Map(); right.forEach((k) => { if (!held.has(k.id)) held.set(k.id, []); held.get(k.id).push(k); });
      const used = new Set(), rest = [];
      for (const k of left) { const twin = held.get(k.id)?.shift(); if (twin) used.add(twin); else rest.push(k); }
      const others = right.filter((k) => !used.has(k));
      for (let i = 0; i < Math.max(rest.length, others.length); i += 1) {
        if (rest[i] && others[i]) below = walk(rest[i], others[i], x.f, out) || below;
        else if (!skipAbsent && noise?.has(`${x.f}>${f}|calls`) !== true) { below = true; found.push({ first: true, f, caller: x.f, fields: ['calls'], side: rest[i] ? 'head' : 'base', at: (rest[i] ?? others[i]).at, node: [rest[i], others[i]], reached: out }); }
      }
    }
    if (own.length > 0) found.push({ first: !below, f: x.f, caller, fields: own, at: x.at, node: [x, y], reached: out });
    return below || own.length > 0;
  };
  walk(a, b, '', true);
  return found;
}

const hashesOf = (one) => new Set(one.texts.filter((t) => /^[0-9a-f]{12}:\d+$/.test(t)).map((t) => t.slice(0, 12)));

/** One case's answer: `same`, `parted` with its first call, or `cannot tell`. `repeats` are further runs of the head. */
export function compareCase(head, base, repeats, pair, { shallow = false } = {}) {
  const runs = [head, base, ...repeats];
  if (runs.some((r) => r === undefined)) return { answer: 'cannot tell', why: 'one side only' };
  if (runs.some((r) => r.twice)) return { answer: 'cannot tell', why: 'name not unique' };
  if (runs.some((r) => r.cut)) return { answer: 'cannot tell', why: 'story cut' };
  if (runs.some((r) => r.concurrent)) return { answer: 'cannot tell', why: 'concurrent' };
  if (head.state !== 'pass' && base.state !== 'pass') return { answer: 'cannot tell', why: 'stopped on both sides' };
  if (runs.some((r) => r.state !== 'pass' && r.state !== 'fail')) return { answer: 'cannot tell', why: 'did not run' };
  const names = pair(hashesOf(head), hashesOf(base));
  const ids = new Map();
  const h = tree(head, names.head, shallow, ids), b = tree(base, names.base, shallow, ids);
  const stopped = head.state !== base.state;
  let raw = part(h, b, undefined, stopped);
  const rawCount = raw.filter((p) => p.first).length;
  const noise = new Set();
  if (raw.length > 0) {
    for (const again of repeats) for (const p of part(h, tree(again, names.head, shallow, ids), undefined, false)) for (const field of p.fields) noise.add(`${p.caller}>${p.f}|${field}`);
    if (noise.size > 0) raw = part(h, b, noise, stopped);
  }
  const firsts = raw.filter((p) => p.first).sort((x, y) => x.at - y.at);
  const reaction = !stopped ? 'none' : (head.state === 'fail' ? head : base).error?.asserted ? 'asserted' : 'threw';
  if (firsts.length === 0) return { answer: 'same', reaction, noise: noise.size, raw: rawCount };
  const show = (p) => ({ call: names.label(p.f), caller: p.caller === '(case)' || p.caller === '' ? 'the test' : names.label(p.caller), fields: p.fields, side: p.side, reached: p.reached,
    head: p.node[0] && { args: p.node[0].args, outcome: [p.node[0].o, p.node[0].v] }, base: p.node[1] && { args: p.node[1].args, outcome: [p.node[1].o, p.node[1].v] } });
  return { answer: 'parted', reaction, first: show(firsts[0]), calls: [...new Set(firsts.map((p) => names.label(p.f)))], firsts: firsts.length, noise: noise.size, raw: rawCount };
}
