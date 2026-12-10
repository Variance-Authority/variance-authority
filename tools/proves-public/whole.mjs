// node whole.mjs <rows.jsonl> [--list] : what the breaks of whole regions say beside the fine breaks on their lines; --list names the contradicted survivors.
import { readFileSync } from 'node:fs'; import { pathToFileURL } from 'node:url';
/** A row's letters, one per test of the ask; `.` is a test the row did not ask. */
export const VERDICTS = { P: 'proven', N: 'noticed', F: 'failed', S: 'survived', H: 'hung', R: 'notReached', U: 'unjudged' };
const caught = (row) => /[PNF]/.test(row.verdicts), survived = (row) => !caught(row) && row.verdicts.includes('S'), says = (row) => caught(row) || survived(row);

/** The fine break that negates the whole condition of the `if` whose taken side `row` is; undefined where the line does not settle which condition that is. */
function negationOf(row, rows) {
  const beside = rows.filter((each) => each.file === row.file && each.fn === row.fn && each.line === row.line);
  const ends = beside.filter(({ operator }) => operator === 'alwaysTaken').map(({ end }) => end);
  // An `else if` line starts two branches, and the shorter is its own side.
  if (row.text.split(/\bif \(/).length !== 2 || /\?.*:/.test(row.text) || row.end !== Math.min(...ends) || ends.filter((end) => end === row.end).length !== 1) return undefined;
  const negated = beside.filter(({ operator, unbroken }) => operator === 'negated' && unbroken === undefined), whole = negated.filter(({ change }) => change === 'condition negated');
  if (whole.length > 0) return whole.length === 1 ? whole[0] : undefined;
  return negated.length === 1 && /\bif \(![\w.$]+(\([^()]*\))?\)/.test(row.text) ? negated[0] : undefined;
}

function main([path, list]) {
  const counts = new Map(), contradicted = [];
  const add = (project, what) => { const row = counts.get(what) ?? {}; for (const each of [project, 'all']) row[each] = (row[each] ?? 0) + 1; counts.set(what, row); };
  for (const { project, id, rows } of readFileSync(path, 'utf8').trim().split('\n').map((line) => JSON.parse(line))) {
    for (const row of rows) {
      add(project, 'rows');
      if (row.change !== undefined) { add(project, 'fine break'); continue; }
      if (row.unbroken !== undefined || !says(row)) { add(project, 'whole region, no verdict or not broken'); continue; }
      const fine = rows.filter((each) => each.change !== undefined && each.unbroken === undefined && each.file === row.file && each.line >= row.line && each.line <= row.end && says(each));
      const there = fine.length === 0 ? 'no fine break judged there' : fine.some(survived) ? 'a fine break survives there' : 'every fine break judged there is caught';
      if (caught(row)) { add(project, 'whole region, failed'); add(project, `  failed, ${there}`); continue; }
      add(project, 'whole region, survived');
      if (row.operator !== 'alwaysTaken') { add(project, '  survived, not always taken'); add(project, `    ${there}`); continue; }
      add(project, '  survived, always taken');
      // A test the row did not ask never took the branch, so to it the negated condition and the branch always taken are one break.
      const others = [...(negationOf(row, rows)?.verdicts ?? '')].filter((each, test) => /[PNF]/.test(each) && (row.verdicts[test] ?? '.') === '.').length;
      if (others > 0) { add(project, '    contradicted: a test not asked catches the negated condition'); contradicted.push(`${project}/${id}  ${row.file}:${row.line}-${row.end}  asked ${row.verdicts.replaceAll('.', '').length}, caught by ${others} not asked  ${row.text}`); }
    }
  }
  const projects = [...new Set([...counts.values()].flatMap(Object.keys))].filter((each) => each !== 'all').sort();
  for (const [what, row] of [...counts].sort(([a], [b]) => ORDER(a) - ORDER(b))) console.log(`${what.padEnd(68)}${[...projects, 'all'].map((each) => `${each} ${row[each] ?? 0}`).join('  ')}`);
  if (list === '--list') console.log(`\n${contradicted.join('\n')}`);
}
const SECTIONS = ['rows', 'fine break', 'whole region, no verdict', 'whole region, failed', '  failed', 'whole region, survived', '  survived, not', '    no fine', '    a fine', '    every', '  survived, always', '    contradicted'];
const ORDER = (what) => SECTIONS.findIndex((each) => what.startsWith(each));
if (import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2));
