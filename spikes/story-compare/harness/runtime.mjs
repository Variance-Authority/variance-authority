// Throwaway: the recorder a wrapped text calls. One call tree per case, written when the test file ends.
import { types } from 'node:util';
import { mkdirSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join } from 'node:path';

const DEPTH = 4, VALUES = 200, LIMIT = 1_000_000;
const deep = process.env.STORY_MODE !== 'shallow';
const table = new Map();
const texts = [];
const intern = (text) => { let at = table.get(text); if (at === undefined) { at = texts.length; texts.push(text); table.set(text, at); } return at; };

const str = (h, s) => { for (let i = 0; i < s.length; i += 1) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193); return Math.imul(h ^ 0x9e37, 0x01000193); };
const own = Object.getOwnPropertyDescriptor, keysOf = Object.keys, protoOf = Object.getPrototypeOf, isArray = Array.isArray;
const mapEach = Map.prototype.forEach, setEach = Set.prototype.forEach;
const mapSize = own(Map.prototype, 'size').get, setSize = own(Set.prototype, 'size').get;
const dateTime = Date.prototype.getTime;

function kindOf(v) {
  if (types.isProxy(v)) return 'proxy';
  if (isArray(v)) return `Array(${v.length})`;
  if (types.isMap(v)) return `Map(${mapSize.call(v)})`;
  if (types.isSet(v)) return `Set(${setSize.call(v)})`;
  let proto = protoOf(v), steps = 0;
  if (proto === null) return `null-proto(${keysOf(v).length})`;
  while (proto !== null && steps++ < 8) {
    if (types.isProxy(proto)) return 'proxy';
    const made = own(proto, 'constructor')?.value;
    if (typeof made === 'function') { const name = own(made, 'name')?.value; return `${typeof name === 'string' ? name : '?'}(${keysOf(v).length})`; }
    proto = protoOf(proto);
  }
  return '?';
}

let h = 0, h2 = 0, left = 0, cut = false;
const add = (s) => { h = str(h, s); h2 = str(h2 ^ 0x5bd1, s); };
function walk(v, depth, seen) {
  if (left-- <= 0) { cut = true; return; }
  const t = typeof v;
  if (v === null || (t !== 'object' && t !== 'function')) { add(t === 'string' ? `"${v}` : Object.is(v, -0) ? '-0' : String(v)); return; }
  if (t === 'function') { add('fn'); return; }
  const at = seen.indexOf(v);
  if (at !== -1) { add(`^${at}`); return; }
  const kind = kindOf(v);
  add(kind);
  if (kind === 'proxy') { cut = true; return; }
  if (types.isDate(v)) { add(String(dateTime.call(v))); return; }
  if (depth === 0) { if (keysOf(v).length > 0) cut = true; return; }
  seen.push(v);
  if (types.isMap(v)) mapEach.call(v, (value, key) => { if (left > 0) { walk(key, depth - 1, seen); walk(value, depth - 1, seen); } else cut = true; });
  else if (types.isSet(v)) setEach.call(v, (value) => { if (left > 0) walk(value, depth - 1, seen); else cut = true; });
  else {
    const keys = keysOf(v);
    if (!isArray(v)) keys.sort();
    for (const key of keys) {
      if (left <= 0) { cut = true; break; }
      const held = own(v, key);
      add(key);
      if (held === undefined || held.get) { add('get'); cut = true; } else walk(held.value, depth - 1, seen);
    }
    if (types.isNativeError(v)) add(`${own(v, 'message')?.value}`);
  }
  seen.pop();
}

function spell(v) {
  const t = typeof v;
  if (t === 'string') { if (v.length <= 60) return JSON.stringify(v); h = 1; h2 = 2; add(v); return `${JSON.stringify(v.slice(0, 40))}…${v.length}:${h >>> 0}`; }
  if (v === null || (t !== 'object' && t !== 'function')) return Object.is(v, -0) ? '-0' : String(v);
  if (t === 'function') return 'fn';
  const kind = types.isNativeError(v) ? `${kindOf(v)}:${String(own(v, 'message')?.value).slice(0, 60)}` : kindOf(v);
  if (!deep) return kind;
  h = 1; h2 = 2; left = VALUES; cut = false;
  walk(v, DEPTH, []);
  return `${kind}#${(h >>> 0).toString(36)}${(h2 >>> 0).toString(36)}${cut ? '~' : ''}`;
}
const said = (v) => { try { return intern(spell(v)); } catch { return intern('unreadable'); } };
const mutable = (v) => deep && v !== null && typeof v === 'object';

const bucket = (name) => ({ name, kids: [], count: 0, cut: false, planted: 0, entered: 0 });
let current = bucket('(load)');
const cases = [current];
let cur = null;

globalThis.__T = {
  i(hash, k, args) {
    const v = { f: intern(`${hash}:${k}`), a: args.map(said), raw: args.some(mutable) ? args : null, o: -1, v: -1, z: null, kids: [], prev: cur, off: false, done: false };
    if (current.count++ < LIMIT) (cur === null ? current : cur).kids.push(v); else current.cut = true;
    cur = v;
    return v;
  },
  r(v, value) {
    v.o = 0;
    if (types.isPromise(value)) { v.v = intern('Promise'); } else v.v = said(value);
    return value;
  },
  x(v, error) { if (v.off) this.c(v); v.o = 1; v.v = said(error); return error; },
  o(v) {
    if (v.off) this.c(v);
    if (v.o === -1) { v.o = 0; v.v = intern('undefined'); }
    if (v.raw !== null) { v.z = v.raw.map((each, at) => (mutable(each) ? said(each) : v.a[at])); v.raw = null; }
    v.done = true;
    cur = v.prev; v.prev = null;
  },
  s(v, value) { v.off = true; cur = v.prev; v.prev = null; return value; },
  w(v, value) { this.c(v); return value; },
  c(v) { if (v.off) { v.off = false; v.prev = cur; cur = v; } },
};

const plain = (v) => v !== null && typeof v === 'object' && !types.isProxy(v) && (protoOf(v) === Object.prototype || protoOf(v) === null);
globalThis.__P = (v) => {
  current.entered += 1;
  let other = v;
  if (typeof v === 'number') other = v + 1;
  else if (typeof v === 'boolean') other = !v;
  else if (typeof v === 'string') other = `${v}~`;
  else if (plain(v) && keysOf(v).length > 0) { other = { ...v }; delete other[keysOf(v)[0]]; }
  if (!Object.is(other, v)) current.planted += 1;
  return other;
};

const fullName = (task) => (task.suite && task.suite.name ? `${fullName(task.suite)} > ${task.name}` : task.name);
beforeEach((ctx) => {
  current = bucket(fullName(ctx.task));
  current.task = ctx.task;
  cur = null;
  cases.push(current);
});
afterAll(() => {
  const out = process.env.STORY_OUT;
  if (!out) return;
  const file = expect.getState().testPath;
  const numbers = [];
  const put = (v) => {
    numbers.push(v.f, v.done ? v.o : 2, v.v, v.a.length, ...v.a, v.z === null ? 0 : 1, ...(v.z ?? []), v.kids.length);
    v.kids.forEach(put);
  };
  const told = cases.filter((c) => c.task).map((c) => {
    const start = numbers.length;
    c.kids.forEach(put);
    const error = c.task.result?.errors?.[0];
    return { name: c.name, kids: c.kids.length, calls: c.count, cut: c.cut, planted: c.planted, entered: c.entered, concurrent: c.task.concurrent === true, state: c.task.result?.state, error: error && { name: error.name, message: String(error.message).slice(0, 200), asserted: error.name === 'AssertionError' || 'matcherResult' in error || String(error.stack).includes('toMatch') }, at: [start, numbers.length] };
  });
  mkdirSync(out, { recursive: true });
  const name = file.replace(process.cwd(), '').replace(/[^\w.]+/g, '_');
  writeFileSync(join(out, `${name}.json.gz`), gzipSync(JSON.stringify({ file: file.replace(`${process.cwd()}/`, ''), texts, cases: told, numbers })));
}, 120_000);
