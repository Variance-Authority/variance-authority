// Picks the changes by the rule in PROTOCOL.md. Usage: node pick.mjs <corpus folder> > changes.json
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const PROJECTS = {
  excalidraw: { pin: '02fbf77ded170d9405ca7c4b94f30c4652d8278a', source: /^(packages\/[^/]+|excalidraw-app)\// },
  hono: { pin: '4768f6665e5f5d3ed9c6dfe6ed80760669305fcc', source: /^src\// },
  // The application's replacement (PROTOCOL.md); its source is loot-core, the one package run under Node.
  actual: { pin: '10a8b3486f73d46021ffda6a24bd581c5e70a8d5', source: /^packages\/loot-core\/src\// },
};
const NOT_SOURCE = /\.d\.ts$|\.(test|spec|stories)\.tsx?$|(^|\/)(tests?|__tests__|__mocks__|fixtures)\//;
const out = {};
const only = process.argv[3];
for (const [name, { pin, source }] of Object.entries(PROJECTS).filter(([name]) => only === undefined || name === only)) {
  const git = (...args) => execFileSync('git', ['-C', join(process.argv[2], name), ...args], { encoding: 'utf8', maxBuffer: 1 << 28 });
  const picked = { real: [], refactor: [] };
  // PROTOCOL.md says 400; the refactors needed more, and the real changes are the same either way (RESULTS.md, Deviations).
  const commits = git('log', '--first-parent', '-1500', '--format=%H%x09%s', pin).trim().split('\n').map((line) => line.split('\t'));
  for (const [sha, title] of commits) {
    const kind = /^(fix|feat|perf)\b/.test(title) ? 'real' : /^refactor\b/.test(title) ? 'refactor' : undefined;
    if (kind === undefined || picked[kind].length === 8) continue;
    const rows = git('diff', '--name-status', '-M', `${sha}^1`, sha).trim().split('\n').map((line) => line.split('\t'));
    if (rows.some((row) => /(^|\/)(package\.json|yarn\.lock|bun\.lockb?|package-lock\.json|pnpm-lock\.yaml)$/.test(row.at(-1)))) continue;
    const isSource = (file) => source.test(file) && /\.tsx?$/.test(file) && !NOT_SOURCE.test(file);
    const touched = rows.filter((row) => row.slice(1).some(isSource));
    if (touched.length < 1 || touched.length > 10 || touched.some(([status]) => status !== 'M')) continue;
    const tests = rows.filter((row) => /\.(test|spec)\.tsx?$|\.snap$/.test(row.at(-1))).map(([status, ...files]) => ({ status: status[0], file: files.at(-1) }));
    picked[kind].push({ sha, title, source: touched.map((row) => row[1]), tests });
  }
  out[name] = { pin, ...picked };
}
process.stdout.write(`${JSON.stringify(out, null, 1)}\n`);
