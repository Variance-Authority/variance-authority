// Which planted cases today's comparison (A, refs corrected) and the call tree (B) each part. Usage: node overlap.mjs <out> <project>
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { compareCase, load, pairing } from './compare.mjs';

const [outRoot, project] = process.argv.slice(2);
const out = join(outRoot, project), pair = pairing(join(out, 'tables'));
const rows = [], onlyB = new Map();
for (const id of readdirSync(out).filter((f) => f.startsWith('plant-') && !f.endsWith('.json'))) {
  const head = load(join(out, id, 'head1/story')), again = load(join(out, id, 'head2/story'));
  for (const plant of readdirSync(join(out, id)).filter((f) => /^plant\d+$/.test(f))) {
    const file = join(out, id, `today-${plant}.json`);
    if (!existsSync(file)) continue;
    const other = load(join(out, id, plant, 'story')), today = JSON.parse(readFileSync(file, 'utf8'));
    const row = { plant: `${id.slice(6)} ${plant}`, planted: 0, asIs: 0, A: 0, B: 0, both: 0, onlyA: 0, onlyB: 0, neither: 0, clean: 0, falseAsIs: 0, falseA: 0, falseB: 0 };
    for (const [key, one] of head) {
      const there = other.get(key);
      if (one.state !== 'pass' || there?.state !== 'pass' || one.twice) continue;
      const told = compareCase(one, there, [again.get(key)], pair, { shallow: true });
      const asIs = today[key]?.parted === true, a = today[key]?.corrected?.parted === true, b = told.answer === 'parted';
      if (!(there.planted > 0)) { row.clean += 1; row.falseAsIs += asIs; row.falseA += a; row.falseB += b; continue; }
      row.planted += 1; row.asIs += asIs; row.A += a; row.B += b;
      row[a && b ? 'both' : a ? 'onlyA' : b ? 'onlyB' : 'neither'] += 1;
      if (b && !a) { const at = `${row.plant}: ${JSON.stringify(told.first).slice(0, 420)}`; onlyB.set(at, (onlyB.get(at) ?? 0) + 1); }
    }
    rows.push(row);
  }
}
const total = { plant: 'all' };
for (const row of rows) for (const [k, v] of Object.entries(row)) if (k !== 'plant') total[k] = (total[k] ?? 0) + v;
console.table([...rows, total]);
for (const [at, count] of [...onlyB].sort((a, b) => b[1] - a[1])) console.log(count, at);
