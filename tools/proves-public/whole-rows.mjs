// node whole-rows.mjs <clones> <answers> : one line per `--format json` answer in <answers>, named <project>-<id>.json, small enough to keep: each row with one letter per test.
import { readdirSync, readFileSync } from 'node:fs'; import { join } from 'node:path';
import { VERDICTS } from './whole.mjs';
const [clones, answers] = process.argv.slice(2);
const letter = Object.fromEntries(Object.entries(VERDICTS).map(([each, verdict]) => [verdict, each]));
for (const name of readdirSync(answers).filter((each) => each.endsWith('.json')).sort()) {
  const [project, ...id] = name.slice(0, -'.json'.length).split('-'), { regions } = JSON.parse(readFileSync(join(answers, name), 'utf8'));
  const tests = [...new Set(regions.flatMap(({ verdicts }) => Object.keys(verdicts)))], lines = new Map();
  const lineOf = (file, line) => { if (!lines.has(file)) lines.set(file, readFileSync(join(clones, project, file), 'utf8').split('\n')); return lines.get(file)[line - 1].trim(); };
  const rows = regions.map(({ file, fn, line, end, operator, change, unbroken, verdicts }) => ({
    file, fn, line, end, operator, change: change?.text, column: change?.column, unbroken,
    // The line an always taken branch starts on, to tell which condition decides it.
    text: operator === 'alwaysTaken' ? lineOf(file, line) : undefined,
    verdicts: tests.map((test) => { if (!(test in verdicts)) return '.'; const each = letter[verdicts[test]]; if (each === undefined) throw new Error(`${name}: verdict ${verdicts[test]}`); return each; }).join('').replace(/\.+$/, ''),
  }));
  console.log(JSON.stringify({ project, id: id.join('-'), tests: tests.length, rows }));
}
