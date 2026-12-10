// node place.mjs <sample.json> <blind-answers.json> <out.json> : my placement of each sampled row, the second reader's, and the shares.
import { readFileSync, writeFileSync } from 'node:fs';
const [sample, blind, out] = process.argv.slice(2);
const CRASH = new Set([27, 32, 35, 41, 43, 53, 54, 55, 59, 61, 65, 105]), SETUP = new Set([12, 19, 20, 23, 68]);
// No test that proved the row is an assertion.
const NONE = new Set([19, 20, 27, 32, 35, 54, 61, 65, 68, 105]);
// The check that a planted fault is caught. I read the check as the act's, the second reader as setup never left.
const CALIBRATION = new Set([96, 98, 108, 110, 112, 114, 117]);
const { rows } = JSON.parse(readFileSync(sample, 'utf8')), second = JSON.parse(readFileSync(blind, 'utf8'));
const theirs = new Map((Array.isArray(second) ? second : second.rows ?? second.answers).map((a) => [a.n, a.place]));
const wilson = (k, n, z = 1.96) => { const p = k / n, d = 1 + z * z / n, c = (p + z * z / 2 / n) / d, h = z * Math.sqrt(p * (1 - p) / n + z * z / 4 / n / n) / d; return `${k}/${n} = ${(100 * p).toFixed(0)}% (${Math.abs(100 * (c - h)).toFixed(0)}-${(100 * (c + h)).toFixed(0)})`; };
const placed = rows.map((r) => ({ n: r.n, project: r.project, source: r.source, operator: r.operator, change: r.change, test: r.tests[0].name, error: r.tests[0].error, provingTests: r.tests.length, placement: CRASH.has(r.n) ? 'crash' : SETUP.has(r.n) ? 'setup' : 'assertion', noAssertionAtAll: NONE.has(r.n), calibration: CALIBRATION.has(r.n) || undefined, second: theirs.get(r.n) }));
const say = (of) => ({ crash: wilson(of.filter((r) => r.placement === 'crash').length, of.length), setup: wilson(of.filter((r) => r.placement === 'setup').length, of.length), notAssertion: wilson(of.filter((r) => r.placement !== 'assertion').length, of.length), noAssertionAtAll: wilson(of.filter((r) => r.noAssertionAtAll).length, of.length), ifCalibrationIsSetup: wilson(of.filter((r) => r.placement !== 'assertion' || r.calibration).length, of.length) });
const both = placed.filter((r) => r.second), shares = { all: say(placed) };
for (const p of new Set(placed.map((r) => r.project))) shares[p] = say(placed.filter((r) => r.project === p));
const result = { shares, agreement: `${both.filter((r) => r.second === r.placement).length}/${both.length}`, disagreements: both.filter((r) => r.second !== r.placement).map((r) => r.n), placed };
writeFileSync(out, JSON.stringify(result, null, 1)); console.log(JSON.stringify({ ...result, placed: undefined }, null, 1));
