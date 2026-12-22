import { isDeepStrictEqual } from 'node:util';
import { canonicalize } from '@variance-authority/core/format';

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

/** The paths at which two values differ, through objects only: a list is one answer. */
function differing(right, wrong, path = []) {
  if (isDeepStrictEqual(right, wrong)) return [];
  if (!isObject(right) || !isObject(wrong)) return [path];
  return [...new Set([...Object.keys(right), ...Object.keys(wrong)])]
    .flatMap((key) => differing(right[key], wrong[key], [...path, key]));
}

const at = (value, path) => path.reduce((inner, key) => inner?.[key], value);

function withAnswer(right, wrong, [key, ...rest]) {
  const { [key]: replaced, ...others } = right;
  if (rest.length > 0) return { ...others, [key]: withAnswer(replaced, wrong[key], rest) };
  return Object.hasOwn(wrong, key) ? { ...others, [key]: wrong[key] } : others;
}

/** What the plan's wrong policies answered: a file without one of them would leave its answers untried. */
export function policiesOf({ path, checks }, policies) {
  const own = policies.filter((given) => given.path === path);
  const missing = checks.filter(({ name, violates }) => violates !== undefined && !own.some(({ policy }) => policy === name));
  if (missing.length > 0) {
    throw new Error(`${path}: the wrong cases hold none of ${missing.map(({ name }) => name).join(', ')}; write them with tools/tla-plan.mjs --wrong-cases`);
  }
  return own;
}

/**
 * Every wrong answer a plan's wrong policies give, one field at a time.
 *
 * What a case holds beside its answers is the question the model was asked. A wrong policy
 * is asked the same questions, so its cases pair with the plan's by them. A plan that leaves an
 * answer a wrong policy changes out of `answers` is refused here, because then the questions differ.
 */
export function wrongAnswers({ path, cases, answers, policies }) {
  const question = (row) => canonicalize(Object.fromEntries(Object.entries(row).filter(([key]) => !answers.includes(key))));
  const asked = new Map(cases.map((row) => [question(row), row]));
  if (asked.size !== cases.length) throw new Error(`${path}: two cases differ only in their answers (${answers.join(', ')})`);
  const swaps = new Map();
  for (const { policy, cases: given } of policies) {
    const told = Map.groupBy(given, question);
    const odd = [...asked.keys()].find((key) => !told.has(key)) ?? [...told.keys()].find((key) => !asked.has(key));
    if (odd !== undefined) {
      throw new Error(`${path}/${policy}: its cases and the plan's do not share the question ${odd}; name every field a policy decides in "answers"`);
    }
    for (const [key, rows] of told) {
      const right = asked.get(key);
      for (const wrong of rows) {
        for (const field of differing(right, wrong)) {
          const swapped = withAnswer(right, wrong, field);
          const id = canonicalize([right, swapped]);
          const swap = swaps.get(id) ?? { path, case: right, swapped, field, policies: new Set() };
          swap.policies.add(policy);
          swaps.set(id, swap);
        }
      }
    }
  }
  return [...swaps.values()].map((swap) => ({ ...swap, policies: [...swap.policies] }));
}

/** The tests of a plan's replays that said they run this case. */
export function replayersOf(row, replays, reports) {
  return reports.filter((report) => replays.includes(report.name)).flatMap((report) => report.assertionResults
    .filter(({ meta }) => meta.replayed?.some((one) => isDeepStrictEqual(one, row))));
}

/** Packs swaps into runs in which no test meets two, so a failure has one cause. */
export function rounds(swaps, reports) {
  const packed = [];
  for (const swap of swaps) {
    const tests = replayersOf(swap.case, swap.replays, reports);
    let round = packed.find(({ busy }) => !tests.some((test) => busy.has(test)));
    if (round === undefined) packed.push(round = { busy: new Set(), swaps: [] });
    for (const test of tests) round.busy.add(test);
    round.swaps.push(swap);
  }
  return packed.map((round) => round.swaps);
}

/** The swaps of one run that no replay noticed, one message each. */
export function unread(swaps, reports) {
  return swaps.flatMap(({ path, case: row, swapped, field, policies, replays }) => {
    const tests = replayersOf(row, replays, reports);
    if (tests.length === 0) throw new Error(`${path}: no replay ran ${JSON.stringify(row)} when its answer was replaced`);
    const failed = tests.filter((test) => test.status === 'failed');
    if (failed.length > 0 && failed.every((test) => test.failureMessages?.some((message) => /timed out in \d+ms/u.test(message)))) {
      throw new Error(`${path}: a replay timed out with ${field.join('.')} replaced, which says nothing about whether it compares it`);
    }
    if (failed.length > 0) return [];
    return [[
      `${path}: no replay compares ${field.join('.')}`,
      `  the model answers ${JSON.stringify(at(row, field))}, and the replays also pass with ${JSON.stringify(at(swapped, field))} from ${policies.join(', ')}`,
      `  in ${JSON.stringify(row)}`,
    ].join('\n')];
  });
}
