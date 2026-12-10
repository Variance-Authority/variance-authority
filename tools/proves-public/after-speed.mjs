// node after-speed.mjs <clones> <outdir> <truth|function|before> : the protocol's untimed and one-function asks over the Vitest pairs.
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { capped } from './capped.mjs';
import { SUBJECTS } from './subjects.mjs';
const [clones, out, step] = process.argv.slice(2);
const dir = join(out, step); mkdirSync(dir, { recursive: true });
const sha = (s) => createHash('sha256').update(s).digest('hex');
const FINE = new Set(['negated', 'swapped', 'bumped', 'callRemoved', 'propertyRemoved']);
const note = (row) => { appendFileSync(join(out, `${step}.jsonl`), `${JSON.stringify(row)}\n`); console.log(JSON.stringify(row)); };
const ask = async (s, name, mode) => {
  const root = join(clones, s.project), to = join(dir, `${s.project}-${s.id}${name}.json`);
  const inner = `cd ${s.pkg} && ${join(root, 'node_modules/.bin/vitest')} run --config ${s.config}.variance.config.ts ${relative(s.pkg, s.test)}`;
  const r = await capped([process.execPath, join(import.meta.dirname, 'ask.mjs'), root, to, s.test, s.source, mode, '--', 'sh', '-c', inner], { cwd: root });
  const said = r.out.split('\n').filter((l) => l.startsWith('{"seconds"')).pop(); const tail = r.out.slice(-600); delete r.out;
  return { ...r, wall: r.seconds, ...(said ? JSON.parse(said) : { tail }), to };
};
for (const s of SUBJECTS) {
  const { project, id } = s, root = join(clones, project);
  if (step === 'truth') { note({ project, id, ...await ask(s, '', 'cold') }); continue; }
  if (step === 'before') { if (project === 'query' || project === 'db') note({ project, id, ...await ask(s, '', 'cold') }); continue; }
  if (project === 'db') continue;
  const from = join(out, 'truth', `${project}-${id}.json`);
  if (!existsSync(from)) { note({ project, id, missing: from }); continue; }
  const { regions } = JSON.parse(readFileSync(from, 'utf8'));
  const fn = [...new Set(regions.filter((r) => FINE.has(r.operator) && r.file === s.source && r.fn).map((r) => r.fn))].sort((a, b) => (sha(`${s.source}#${a}`) < sha(`${s.source}#${b}`) ? -1 : 1))[0];
  if (fn === undefined) { note({ project, id, none: 'no function with a fine break' }); continue; }
  const whole = regions.find((r) => r.fn === fn && r.kind === 'function' && !FINE.has(r.operator));
  rmSync(join(root, 'node_modules/.cache/variance-authority/proves'), { recursive: true, force: true });
  const asks = [];
  for (let n = 1; n <= 6; n++) { const a = await ask(s, `-${n}`, 'keep'); asks.push({ wall: a.wall, pastCap: a.pastCap, rows: a.rows, fnRows: a.refused || !a.rows ? 0 : JSON.parse(readFileSync(a.to, 'utf8')).regions.filter((r) => r.fn === fn && r.file === s.source && (r.unbroken || Object.keys(r.verdicts).length)).length, loadBefore: a.loadBefore }); if (a.pastCap === 0 || a.rows === undefined) break; }
  let stryker;
  if (whole) {
    const cwd = join(root, s.pkg);
    writeFileSync(join(cwd, 'stryker.bench.json'), JSON.stringify({ testRunner: 'vitest', plugins: ['@stryker-mutator/vitest-runner'], vitest: { configFile: `${s.config}.stryker.config.ts` }, coverageAnalysis: 'perTest', concurrency: 4, ignoreStatic: false, mutate: [`${relative(s.pkg, s.source)}:${whole.line}-${whole.end}`], reporters: ['clear-text'], checkers: [], tempDirName: '.stryker-tmp', allowConsoleColors: false }));
    const r = await capped([join(root, 'node_modules/.bin/stryker'), 'run', 'stryker.bench.json'], { cwd, env: { BENCH_TEST_FILE: `**/${relative(s.pkg, s.test).split('/').slice(-2).join('/')}` } });
    stryker = { seconds: r.seconds, exit: r.exit, loadBefore: r.loadBefore, head: r.out.split('\n').find((l) => l.startsWith('All files'))?.trim() };
  }
  note({ project, id, fn, lines: whole && `${whole.line}-${whole.end}`, asks, stryker });
}
