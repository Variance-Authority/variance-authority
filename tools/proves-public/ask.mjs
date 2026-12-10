// node ask.mjs <clone root> <out.json> <test> <source|-> <keep|cold> -- <command...>
// One ask through the build the clone links, with the policy `variance proves` uses and the CLI's cap. Every row is
// written out, and each stop carries its error's name and message, which the printed answer leaves out.
import { realpathSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const [root, out, file, source, mode, , ...command] = process.argv.slice(2);
const sense = realpathSync(join(root, 'node_modules/@variance-authority/sense'));
const { protectionOf, EXTREME } = await import(pathToFileURL(join(sense, 'dist/test-selection/index.js')).href);
const kept = join(root, 'node_modules/.cache/variance-authority/proves');
if (mode === 'cold') rmSync(kept, { recursive: true, force: true });
const policy = mode === 'keep' ? EXTREME : { ...EXTREME, stop: (end) => { const at = EXTREME.stop(end); return { ...(typeof at === 'object' ? at : { limit: at }), error: end.last?.error, message: end.last?.message?.slice(0, 600) }; } };
const began = performance.now();
const answer = await protectionOf({ root: realpathSync(root), file, ...(source === '-' ? {} : { source }), command, cwd: root, limit: 20, policy });
const seconds = +((performance.now() - began) / 1000).toFixed(1);
if (mode === 'cold') rmSync(kept, { recursive: true, force: true });
const rows = (answer.regions ?? []).map((r) => ({ file: r.region.file, fn: r.region.function, kind: r.region.kind, line: r.region.line, end: r.region.end, operator: r.operator, change: r.change, unbroken: r.unbroken, verdicts: Object.fromEntries(r.verdicts), stops: Object.fromEntries(r.stops) }));
writeFileSync(out, JSON.stringify({ seconds, ...answer, regions: rows }));
const count = {};
for (const r of rows) for (const v of Object.values(r.verdicts)) count[v] = (count[v] ?? 0) + 1;
console.log(JSON.stringify({ seconds, refused: answer.refused, tests: answer.tests, left: answer.left?.length, rows: rows.length, regionCount: answer.regionCount, pastCap: answer.pastCap, unrepeated: answer.unrepeated, repeated: answer.repeated, runs: answer.runs, reused: answer.reused, canary: answer.canary, pairs: count }));
