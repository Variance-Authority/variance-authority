// node speed.mjs <clones> <out.jsonl> [project[/id]] : the protocol's timed rounds, proves and Stryker in turn.
import { appendFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { capped } from './capped.mjs';
import { SUBJECTS } from './subjects.mjs';
const [clones, out, only, roundsArg] = process.argv.slice(2);
const logs = join(dirname(out), 'logs'); mkdirSync(logs, { recursive: true });
export const provesCommand = (s, root) => [join(root, 'node_modules/@variance-authority/cli/dist/variance'), 'proves', '--file', s.test, '--source', s.source, '--', 'sh', '-c', `cd ${s.pkg} && ${join(root, 'node_modules/.bin/vitest')} run --config ${s.config}.variance.config.ts ${relative(s.pkg, s.test)}`];
const strykerRun = async (s, root) => {
  const cwd = join(root, s.pkg), conf = join(cwd, 'stryker.bench.json');
  writeFileSync(conf, JSON.stringify({ testRunner: 'vitest', plugins: ['@stryker-mutator/vitest-runner'], vitest: { configFile: `${s.config}.stryker.config.ts` }, coverageAnalysis: 'perTest', concurrency: 4, ignoreStatic: false, mutate: [relative(s.pkg, s.source)], reporters: ['clear-text', 'json'], jsonReporter: { fileName: 'stryker-report.json' }, checkers: [], tempDirName: '.stryker-tmp', allowConsoleColors: false }));
  return capped([join(root, 'node_modules/.bin/stryker'), 'run', 'stryker.bench.json'], { cwd, env: { BENCH_TEST_FILE: `**/${relative(s.pkg, s.test).split('/').slice(-2).join('/')}` } });
};
for (const s of SUBJECTS) {
  if (only && only !== s.project && only !== `${s.project}/${s.id}`) continue;
  const root = join(clones, s.project);
  const rounds = roundsArg ? +roundsArg : s.project === 'db' ? 2 : 3;
  for (let round = 1; round <= rounds; round++) {
    for (const tool of round % 2 ? ['proves', 'stryker'] : ['stryker', 'proves']) {
      if (tool === 'stryker' && s.project === 'db' && round > 1) continue;
      if (tool === 'proves') rmSync(join(root, 'node_modules/.cache/variance-authority/proves'), { recursive: true, force: true });
      const r = tool === 'proves' ? await capped(provesCommand(s, root), { cwd: root }) : await strykerRun(s, root);
      const text = r.out; delete r.out;
      writeFileSync(join(logs, `${s.project}-${s.id}-${tool}-${round}.log`), text);
      const head = tool === 'proves' ? text.split('\n').find((l) => /\d+ tests?, \d+ regions?/.test(l)) : text.split('\n').find((l) => l.startsWith('All files'));
      const cap = text.split('\n').find((l) => /more breaks? not tried/.test(l));
      const row = { project: s.project, id: s.id, round, tool, ...r, head: head?.trim(), ...(cap ? { pastCap: cap.trim() } : {}) };
      appendFileSync(out, `${JSON.stringify(row)}\n`); console.log(JSON.stringify(row));
    }
  }
}
