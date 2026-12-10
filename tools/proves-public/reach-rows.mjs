// node reach-rows.mjs <ask.txt...> : the answer's rows by verdict, read from what `proves` printed.
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
for (const file of process.argv.slice(2)) {
  const lines = readFileSync(file, 'utf8').split('\n'), at = lines.findLastIndex((l) => /\d+ tests?, \d+ regions?/.test(l));
  if (at < 0) { console.log(JSON.stringify({ file: basename(file), refused: lines.findLast((l) => l.startsWith('`proves`'))?.slice(0, 160) })); continue; }
  const sum = { rows: 0, notBroken: 0, pairs: 0, failed: 0, hung: 0, notJudged: 0, notReached: 0, rowsJudged: 0 }, first = [];
  for (const l of lines.slice(at + 1)) {
    if (!/^ {2}\S+:\d+(-\d+)? {2}/.test(l)) continue;
    sum.rows++;
    if (l.includes('  not broken')) { sum.notBroken++; continue; }
    const [, f, n] = / (\d+)\/(\d+) (?:failed|proven)/.exec(l) ?? ['', 0, 0], of = (w) => Number(new RegExp(`(\\d+) ${w}`).exec(l)?.[1] ?? 0);
    const none = of('not judged') + of('not reached');
    sum.pairs += +n; sum.failed += +f; sum.hung += of('hung'); sum.notJudged += of('not judged'); sum.notReached += of('not reached');
    if (none < +n) { sum.rowsJudged++; if (first.length < 2) first.push(l.trim().slice(0, 170)); }
  }
  console.log(JSON.stringify({ file: basename(file), ...sum, survived: sum.pairs - sum.failed - sum.hung - sum.notJudged - sum.notReached, head: lines[at].trim(), fine: lines.slice(at).find((l) => l.includes('fine breaks not tried'))?.trim().split(' ')[0], cap: lines.slice(at).find((l) => l.includes('more breaks not tried'))?.trim().split(' ')[0], canary: lines.slice(at).find((l) => l.startsWith('The canary'))?.slice(0, 90), first }, null, 0));
}
