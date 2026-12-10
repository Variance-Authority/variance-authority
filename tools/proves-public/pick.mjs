// node pick.mjs <tree.txt> <n> <prefix-regex> : test/source pairs by the protocol's rule
import { readFileSync } from 'node:fs'; import { createHash } from 'node:crypto'; import { basename } from 'node:path';
const [f, n, re] = process.argv.slice(2);
const files = readFileSync(f, 'utf8').split('\n').slice(1).filter(Boolean).map((l) => { const i = l.indexOf(' '); return [l.slice(i + 1), +l.slice(0, i)]; }).filter(([p]) => new RegExp(re).test(p));
const isTest = (p) => /\.(test|spec)\.tsx?$/.test(p);
const by = new Map(); for (const [p, s] of files) if (/\.tsx?$/.test(p) && !isTest(p) && !p.endsWith('.d.ts')) { const b = basename(p).replace(/\.tsx?$/, ''); by.set(b, [...(by.get(b) ?? []), [p, s]]); }
const dir = (p) => p.slice(0, p.lastIndexOf('/'));
const pairs = []; for (const [p, s] of files) { if (!isTest(p) || s < 1500) continue; const b = basename(p).replace(/\.(test|spec)\.tsx?$/, ''); const c = by.get(b) ?? []; const same = c.filter(([q]) => dir(q) === dir(p)); const pick = same.length === 1 ? same[0] : c.length === 1 ? c[0] : undefined; if (!pick || pick[1] < 1500) continue; pairs.push([createHash('sha256').update(p).digest('hex'), p, s, ...pick]); }
pairs.sort((a, b) => a[0] < b[0] ? -1 : 1); console.log(`${pairs.length} pairs`); for (const x of pairs.slice(0, +n)) console.log(x[0].slice(0, 8), x[1], x[2], '<-', x[3], x[4]);
