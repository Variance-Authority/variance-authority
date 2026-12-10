// node sample.mjs <truth dir> <clones> : the protocol's sample of `proven` rows, 30 a project, each with its chosen proving test first.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SUBJECTS } from './subjects.mjs';
const [dir, clones] = process.argv.slice(2);
const sha = (s) => createHash('sha256').update(s).digest('hex'), by = (k) => (a, b) => (k(a) < k(b) ? -1 : 1);
const FINE = new Set(['negated', 'swapped', 'bumped', 'callRemoved', 'propertyRemoved']);
const out = [], size = {};
for (const project of [...new Set(SUBJECTS.map((s) => s.project))]) {
  const rows = SUBJECTS.filter((s) => s.project === project).flatMap((s) => JSON.parse(readFileSync(join(dir, `${project}-${s.id}.json`), 'utf8')).regions.filter((r) => FINE.has(r.operator) && Object.values(r.verdicts).includes('proven')).map((r) => ({ ...r, id: s.id, test: s.test, key: sha(`${r.file}:${r.line}:${r.change.column}:${r.operator}:${r.change.text}`) })));
  size[project] = rows.length;
  for (const r of rows.sort(by((r) => r.key)).slice(0, 30)) {
    const tests = Object.keys(r.verdicts).filter((t) => r.verdicts[t] === 'proven').sort(by(sha)).map((name) => {
      const stop = r.stops[name] ?? {}, [, file, line] = /^(.*?):(\d+)/.exec(stop.at ?? '') ?? [];
      const path = file && join(clones, project, file);
      return { name, ...stop, code: path && existsSync(path) ? readFileSync(path, 'utf8').split('\n')[line - 1]?.trim() : undefined };
    });
    out.push({ n: out.length + 1, project, id: r.id, key: r.key, source: `${r.file}:${r.line}:${r.change.column}`, operator: r.operator, change: r.change.text, test: r.test, tests });
  }
}
console.log(JSON.stringify({ size, rows: out }, null, 1));
