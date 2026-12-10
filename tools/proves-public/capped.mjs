// Run one command at a time in a process group of its own, killed at the cap, with the load average on both sides.
import { spawn } from 'node:child_process';
import { loadavg } from 'node:os';
import { setTimeout as wait } from 'node:timers/promises';
export const CAP = 600_000;
export async function quiet(limit = 14) {
  for (let waited = 0; loadavg()[0] >= limit; waited += 10) { if (waited >= 300) return false; await wait(10_000); }
  return true;
}
export async function capped(command, { cwd, env = {}, cap = CAP }) {
  const calm = await quiet();
  const before = loadavg()[0], began = performance.now();
  const child = spawn(command[0], command.slice(1), { cwd, env: { ...process.env, ...env }, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '', killed = false;
  child.stdout.on('data', (d) => { out += d; }); child.stderr.on('data', (d) => { out += d; });
  // A deadline, not a wait: `spawn`'s own `timeout` ends the child alone, and a runner's workers would outlive it.
  const timer = setTimeout(() => { killed = true; try { process.kill(-child.pid, 'SIGKILL'); } catch {} }, cap);
  const exit = await new Promise((done) => child.on('close', (code) => done(code)));
  clearTimeout(timer);
  return { seconds: +((performance.now() - began) / 1000).toFixed(1), exit, killed, loadBefore: +before.toFixed(1), loadAfter: +loadavg()[0].toFixed(1), calm, out };
}
