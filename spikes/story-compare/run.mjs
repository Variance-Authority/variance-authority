// Runs the protocol, one command at a time, and keeps every run. Usage: node run.mjs <corpus> <out> <project> changes|planted
// A run already kept is not run again, so a stopped matrix goes on where it stopped.
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { transform } from './transform.mjs';
import { listStories } from '../../packages/sense/dist/story/index.js';
import { todayAnswer } from './today.mjs';

const [corpus, outRoot, project, what] = process.argv.slice(2);
const root = resolve(corpus, project), out = resolve(outRoot, project);
const here = (file) => fileURLToPath(new URL(file, import.meta.url));
const config = here('./harness/vitest.config.mjs'), cli = here('../../packages/cli/dist/bin.js');
const { [project]: picked } = JSON.parse(readFileSync(here('./changes.json'), 'utf8'));
const git = (...args) => execFileSync('git', ['-C', root, ...args], { encoding: 'utf8' });
const vitest = join(root, 'node_modules/.bin/vitest');
mkdirSync(out, { recursive: true });

/** One run of the tests; `served` files are read at `since`, by janus. */
function run(id, tests, { mode = '', since, served = [], plant = '', today = '' } = {}) {
  const folder = join(out, id), kept = join(folder, 'run.json');
  if (existsSync(kept)) return JSON.parse(readFileSync(kept, 'utf8'));
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(folder, { recursive: true });
  const report = join(folder, 'report.json');
  const command = [vitest, 'run', '--config', config, ...tests.map((t) => join(root, t))];
  const full = served.length === 0 ? command : [process.execPath, cli, 'janus', '--since', since, ...served.flatMap((f) => ['--file', f]), '--', ...command];
  const load = loadavg()[0], start = performance.now();
  const ran = spawnSync(full[0], full.slice(1), { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28, timeout: 900_000, env: { ...process.env, CI: '1', STORY_PROJECT: project, STORY_MODE: mode, STORY_PLANT: plant, STORY_OUT: join(folder, 'story'), STORY_TABLES: join(out, 'tables'), STORY_REPORT: report, ...(today ? { STORY_TODAY: '1', VARIANCE_AUTHORITY_STORY: today } : {}) } });
  const ms = Math.round(performance.now() - start);
  const told = existsSync(report) ? JSON.parse(readFileSync(report, 'utf8')) : undefined;
  const states = {};
  for (const file of told?.testResults ?? []) for (const t of file.assertionResults) states[`${file.name.replace(`${root}/`, '')} > ${[...t.ancestorTitles, t.title].filter(Boolean).join(' > ')}`] = t.status;
  const answer = { id, ms, load, exit: ran.status, unread: /Not the base's run/.test(ran.stderr), passed: told?.numPassedTests ?? 0, failed: told?.numFailedTests ?? 0, states, errors: (told?.testResults ?? []).filter((f) => f.message).map((f) => f.message.slice(0, 300)), stderr: told && !/Not the base/.test(ran.stderr) ? '' : ran.stderr.slice(-1500) };
  writeFileSync(kept, JSON.stringify(answer));
  console.log(`${id.padEnd(40)} ${String(ms).padStart(7)} ms  load ${load.toFixed(1)}  exit ${ran.status}  passed ${answer.passed} failed ${answer.failed}${answer.unread ? '  UNREAD' : ''}`);
  return answer;
}

/** The test files that import one of `sources`, by path, the first 20. */
function related(id, sources) {
  const kept = join(out, `${id}.related.json`);
  if (existsSync(kept)) return JSON.parse(readFileSync(kept, 'utf8'));
  const ran = spawnSync(vitest, ['list', '--filesOnly', '--json', '--config', config], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28, env: { ...process.env, CI: '1', STORY_PROJECT: project } });
  const all = JSON.parse(ran.stdout.slice(ran.stdout.indexOf('['))).map((t) => t.file.replace(`${root}/`, ''));
  // Vitest lists no files for `related`, so it is walked here: static and dynamic imports, resolved as the project does.
  const files = git('ls-files', '*.ts', '*.tsx').trim().split('\n').filter(Boolean);
  const held = new Set(files), graph = new Map();
  const tryAt = (base) => [base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`, `${base}/index.tsx`, base.replace(/\.js$/, '.ts')].find((f) => held.has(f));
  for (const file of files) {
    const text = existsSync(join(root, file)) ? readFileSync(join(root, file), 'utf8') : '';
    const into = new Set();
    for (const [, spec] of text.matchAll(/(?:from\s*|import\s*\(?\s*|require\(\s*|mock\(\s*)["']([^"']+)["']/g)) {
      let target;
      if (spec.startsWith('.')) target = tryAt(join(file, '..', spec));
      else if (project === 'actual' && spec.startsWith('#')) target = tryAt(join('packages/loot-core/src', spec.slice(1)));
      else if (spec.startsWith('@excalidraw/')) { const [, pkg, ...rest] = spec.split('/'); target = tryAt(join('packages', pkg, 'src', ...rest)) ?? tryAt(join('packages', pkg, ...rest)); }
      if (target) into.add(target);
    }
    graph.set(file, into);
  }
  const back = new Map();
  for (const [file, into] of graph) for (const t of into) { if (!back.has(t)) back.set(t, []); back.get(t).push(file); }
  const reached = new Set(sources), queue = [...sources];
  while (queue.length > 0) for (const f of back.get(queue.pop()) ?? []) if (!reached.has(f)) { reached.add(f); queue.push(f); }
  const found = all.filter((t) => reached.has(t)).sort();
  const answer = { all: found.length, tests: found.slice(0, 20) };
  writeFileSync(kept, JSON.stringify(answer));
  return answer;
}

/** Today's answer for every case: two readings of the checkout's text against one under `label`. */
function today(id, label) {
  const byCase = new Map();
  for (const entry of listStories(root)) { const key = `${entry.file} > ${entry.name}`; if (!byCase.has(key)) byCase.set(key, []); byCase.get(key).push(entry); }
  const answers = {};
  for (const [key, entries] of byCase) {
    const head = entries.filter((e) => e.label === 'head'), other = entries.filter((e) => e.label === label);
    const size = entries.reduce((sum, e) => sum + statSync(e.path).size, 0) / entries.length;
    if (label === 'head') { answers[key] = { size, readings: head.length }; continue; }
    if (head.length === 0 || other.length === 0) { answers[key] = { missing: true }; continue; }
    answers[key] = todayAnswer(root, head, other, label);
  }
  writeFileSync(join(out, id, `today-${label}.json`), JSON.stringify(answers));
}

const clean = (sha) => { git('reset', '-q', '--hard'); git('checkout', '-q', '--detach', sha); };

if (what === 'changes') {
  for (const kind of ['real', 'refactor']) for (const { sha, source, tests } of picked[kind]) {
    const id = sha.slice(0, 9), parent = `${sha}^1`;
    clean(sha);
    const { tests: chosen } = related(id, source);
    const old = tests.filter((t) => t.status === 'M').map((t) => t.file);
    const at = chosen.filter((t) => !tests.some((each) => each.file === t && each.status === 'A'));
    if (at.length === 0) { console.log(`${id} no test imports it`); continue; }
    // Tests and snapshots at the parent's text: on disk, so that only the source is served.
    for (const file of old) writeFileSync(join(root, file), git('show', `${parent}:${file}`));
    const base = { since: parent, served: source };
    run(`${id}/plain`, at);
    run(`${id}/head1`, at, { mode: 'deep' });
    run(`${id}/base1`, at, { mode: 'deep', ...base });
    run(`${id}/head2`, at, { mode: 'deep' });
    run(`${id}/base2`, at, { mode: 'deep', ...base });
    run(`${id}/head3`, at, { mode: 'deep' });
    run(`${id}/shallow`, at, { mode: 'shallow' });
    run(`${id}/served`, at, base);
    // B recorded as B, so its noise is measured under its own conditions, not under C's deeper walk.
    for (const r of ['head1', 'base1', 'head2', 'base2', 'head3']) run(`${id}/s-${r}`, at, { mode: 'shallow', ...(r.startsWith('base') ? base : {}) });
    const changed = tests.filter((t) => /\.(test|spec)\.tsx?$/.test(t.file)).map((t) => t.file);
    if (changed.length > 0) {
      git('reset', '-q', '--hard');
      run(`${id}/new-head1`, changed, { mode: 'deep' });
      run(`${id}/new-base1`, changed, { mode: 'deep', ...base });
      run(`${id}/new-head2`, changed, { mode: 'deep' });
    }
  }
} else {
  clean(picked.pin);
  const files = [...new Set(picked.real.flatMap((c) => c.source))].sort().slice(0, 8);
  for (const file of files) {
    const id = `plant-${file.replace(/[^\w]+/g, '_')}`;
    const { tests } = related(id, [file]);
    const functions = transform(readFileSync(join(root, file), 'utf8'), file).functions.filter((f) => f.returns > 0).slice(0, 3);
    if (tests.length === 0) { console.log(`${file} no test imports it`); continue; }
    run(`${id}/head1`, tests, { mode: 'deep' });
    run(`${id}/head2`, tests, { mode: 'deep' });
    run(`${id}/s-head1`, tests, { mode: 'shallow' });
    run(`${id}/s-head2`, tests, { mode: 'shallow' });
    // Today's recorder keeps one record a checkout, so each file starts with none.
    const labels = new Set(['head', 'again', ...functions.map((f) => `plant${f.k}`)]);
    const done = [...labels].every((label) => existsSync(join(out, id, `today-${label}.json`)));
    if (!done) {
      rmSync(join(root, 'node_modules/.cache/variance-authority'), { recursive: true, force: true });
      for (const name of ['today-one', 'today-two', 'today-again', ...functions.map((f) => `today-plant${f.k}`)]) rmSync(join(out, id, name), { recursive: true, force: true });
      mkdirSync(join(root, 'node_modules/story-plant'), { recursive: true });
      copyFileSync(here('./harness/runtime.mjs'), join(root, 'node_modules/story-plant/setup.mjs'));
      run(`${id}/today-one`, tests, { today: 'head' });
      run(`${id}/today-two`, tests, { today: 'head' });
      run(`${id}/today-again`, tests, { today: 'again' });
      today(id, 'again');
      today(id, 'head');
    }
    for (const f of functions) {
      // On disk, so the planted text is another text to every arm, as an edit is.
      writeFileSync(join(root, file), transform(git('show', `HEAD:${file}`), file, { calls: false, plant: f.k }).code);
      run(`${id}/plant${f.k}`, tests, { mode: 'deep', plant: '1' });
      run(`${id}/s-plant${f.k}`, tests, { mode: 'shallow', plant: '1' });
      if (!done) { run(`${id}/today-plant${f.k}`, tests, { today: `plant${f.k}`, plant: '1' }); today(id, `plant${f.k}`); }
      git('reset', '-q', '--hard');
    }
  }
}
clean(picked.pin);
rmSync(join(root, 'node_modules/story-plant'), { recursive: true, force: true });
