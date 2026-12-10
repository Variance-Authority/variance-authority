// node --import ./trace.mjs ask.mjs ... : keeps the scratch of an ask in $TRACE_DIR and logs when each run started and ended.
// Nothing of the build is changed: spawn and rm are wrapped in the asking process only.
import childProcess from 'node:child_process';
import { appendFileSync, mkdirSync } from 'node:fs';
import fsp from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { join } from 'node:path';
const dir = process.env.TRACE_DIR;
if (dir && !process.env.TRACE_INNER) {
  process.env.TRACE_INNER = '1';
  mkdirSync(dir, { recursive: true });
  const t0 = performance.now(), at = () => +((performance.now() - t0) / 1000).toFixed(2);
  const log = (row) => appendFileSync(join(dir, 'spawns.jsonl'), `${JSON.stringify(row)}\n`);
  let n = 0;
  const { spawn } = childProcess;
  childProcess.spawn = function (command, args, options) {
    const child = spawn.apply(this, arguments), id = n++, started = at();
    const env = options?.env ?? {};
    const plan = Object.values(env).find((v) => typeof v === 'string' && v.endsWith('plan.json'));
    child.on('exit', (code, signal) => log({ id, command: String(command).split('/').pop(), started, ended: at(), code, signal, plan: plan?.split('variance-extreme-')[1]?.split('/').slice(1).join('/') }));
    return child;
  };
  const { rm } = fsp;
  fsp.rm = async (path, options) => (/variance-extreme-[^/]+$/.test(String(path)) ? (await fsp.rename(path, join(dir, 'scratch')).catch((e) => log({ rename: String(e) }))) : rm(path, options));
  syncBuiltinESMExports();
}
