# A budget widened by coverage reaches every untested file

**Date:** 2026-12-11

The edit loop's budget used to run a changed file's own tests and nothing
else, and the near wave ran every importer within two hops under its budget.
This entry replays recent commits of two public corpora to compare those two
orders with the guided one in
[#2377](https://github.com/Variance-Authority/variance-authority/issues/2377):
first the own tests, then the test that entered the most changed regions the
own tests left.

## Method

The corpora are react-hook-form at `6a251d19` and actual's `loot-core` suite at
`10a8b3486`, each recorded whole by its own suite. For each of the 60 most
recent commits that touched non-test source, `replay.sh` applies that commit's
change, reversed, onto the recorded commit. It then asks
`variance select --suite <s> --since HEAD --at-distance 0- --format json` and
restores the tree. `simulate.py` prices three orders from that answer by
each test file's recorded time:

- **loop**: the own tests, shortest first, within 15 s;
- **near**: hops 0–2, ordered own, then hops, then price, within 20 s;
- **guided**: the own tests that fit 15 s, then, among the tests that still fit,
  the one entering the most changed regions left.

A changed region is a function or block a selected test entered. A changed file
that no test entered a region of counts as one region of its own, entered by the
tests whose import trail or read names it.
`guided-replay.mjs` then asked the built change,
`selectSuite({ suite, since: 'HEAD', budget: 15 })`, the same commits. It
applied each commit's whole source change rather than the suite's package
alone, and skipped the commits whose patch no longer applied (1 and 16).

## Results

| 60 commits | react-hook-form | actual loot-core |
| --- | --- | --- |
| changed files with no own test | 20 | 29 |
| ... no test run for it: loop / near / guided | 17 / 4 / 0 | 15 / 1 / 0 |
| changed files whose own tests entered every changed region | 39 | 43 |
| changed regions entered, loop / near / guided | 128 / 173 / 228 of 232 | 534 / 968 / 1058 of 1072 |
| test files run, loop / near / guided | 162 / 420 / 188 | 73 / 225 / 122 |
| recorded seconds, loop / near / guided | 251 / 882 / 364 | 94 / 314 / 166 |
| commits where guided runs fewer / as many / more files than near | 54 / 5 / 1 | 25 / 33 / 2 |
| built selection matching the simulation | 59 of 59 | 44 of 44 |
| `select` with the budget, median / max | 229 ms / 331 ms | 412 ms / 538 ms |

Guided never entered fewer changed regions than near, on any commit. The regions
it left, 4 and 14, were left by the budget. It spends 45–76% more recorded time
than the loop and 47–59% less than near. A commit's patch that no longer applied
was skipped: 1 on react-hook-form, 16 on loot-core.

A region entered is not a fault found: classic coverage says a test ran the
changed code, not that it checks it.

## Harness

<details><summary><code>replay.sh</code></summary>

```zsh
#!/bin/zsh
# replay.sh <corpus-dir> <suite> <pathspec> <count> <outdir>
# For each recent commit touching non-test files under <pathspec>, apply that commit's
# change reversed onto HEAD (the recorded commit), ask `select` for the open leg, restore.
set -u
V=$VA_CHECKOUT/packages/cli/dist/bin.js
cd $1; suite=$2; spec=$3; n=$4; out=$5; mkdir -p $out
for c in $(git log --format=%h -n 400 HEAD~1 -- $spec); do
  files=(${(f)"$(git diff --name-only $c^ $c -- $spec | grep -Ev '(\.test\.|\.spec\.|__tests__|__mocks__|/test/|\.d\.ts$|\.snap$)' | grep -E '\.(ts|tsx|js|jsx|mjs|cjs)$')"})
  (( ${#files} == 0 )) && continue
  git diff $c $c^ -- $files | git apply 2>/dev/null || { git checkout -q -- .; continue; }
  node $V select --suite $suite --since HEAD --at-distance 0- --format json > $out/$c.json 2>$out/$c.err
  git checkout -q -- $files 2>/dev/null; git clean -qfd -- $spec >/dev/null 2>&1
  print $c ${#files}
  (( --n == 0 )) && break
done
```

</details>

<details><summary><code>simulate.py</code></summary>

```python
"""Compare hop-based loop/near selection with coverage-guided selection over replayed `select` answers.

usage: python3 simulate.py <replay-dir> <times.json>
Each <commit>.json is `variance select --at-distance 0- --format json` for one reversed commit.
Single-package corpora: own = hops 0 or `enters` names a changed file (the tier-0 rule).
"""
import json, os, sys, collections

LOOP_S, NEAR_S = 15_000, 20_000
d, times = sys.argv[1], json.load(open(sys.argv[2]))
slowest = max(times.values())
price = lambda t: times.get(t, slowest)

def prefix(cands, budget):
    taken, spent = [], 0
    for t in cands:
        if spent + price(t) > budget: break
        taken.append(t); spent += price(t)
    return taken

tot = collections.Counter(); rows = []
for name in sorted(os.listdir(d)):
    if not name.endswith('.json'): continue
    try: a = json.load(open(os.path.join(d, name)))
    except Exception: tot['unreadable'] += 1; continue
    if 'distances' not in a: tot['not narrowed'] += 1; continue
    reasons = a.get('reasons', [])
    dist = {x['test']: x for x in a['distances']}
    sel = {s['test']: [reasons[i] for i in s['reasons']] for s in a.get('selected', [])}
    changed = sorted({r['file'] for rs in sel.values() for r in rs if r.get('kind') == 'region'} |
                     {x.get('from') for x in a['distances'] if x.get('from')})
    def own_of(t):
        x = dist.get(t, {})
        return x.get('hops') == 0 or bool(set(x.get('enters', [])) & set(changed))
    regioned = {r['file'] for rs in sel.values() for r in rs if r.get('kind') == 'region'}
    def units(t):  # changed regions the test entered; a changed file no test entered a region of is one unit, named by the reason
        out = set()
        for r in sel.get(t, []):
            k = r.get('kind')
            if k == 'region': out.add((r['file'], r['name'], r['path']))
            elif k == 'reader':
                g = r.get('region')
                if g: out.add((g['file'], g['name'], g['path']))
                elif r['file'] not in regioned: out.add((r['file'], '*', '*'))
            elif k == 'importer' and r['trail'] and r['trail'][0] not in regioned: out.add((r['trail'][0], '*', '*'))
        return out
    tests = list(dist)
    own = [t for t in tests if own_of(t)]
    hops = lambda t: dist[t].get('hops', 1 << 30)
    # today
    loop = prefix(sorted(own, key=lambda t: (price(t), t)), LOOP_S)
    near_c = sorted([t for t in tests if hops(t) <= 2], key=lambda t: (0 if own_of(t) else 1, 0 if own_of(t) else hops(t), price(t), t))
    near = prefix(near_c, NEAR_S)
    # guided: own, then greedy additional changed-region coverage among the rest
    allu = set().union(*[units(t) for t in tests]) if tests else set()
    covered = set().union(*[units(t) for t in own]) if own else set()
    ownp = prefix(sorted(own, key=lambda t: (price(t), t)), LOOP_S)
    covered = set().union(*[units(t) for t in ownp]) if ownp else set()
    gap = allu - covered; fill = []; spent = sum(price(t) for t in ownp)
    rest = sorted([t for t in tests if t not in own], key=lambda t: (hops(t), price(t), t))
    while gap:
        fits = [t for t in rest if spent + price(t) <= LOOP_S]
        best = max(fits, key=lambda t: len(units(t) & gap), default=None)  # max keeps the first: nearest, then shortest
        if best is None or not units(best) & gap: break
        fill.append(best); gap -= units(best); rest.remove(best); spent += price(best)
    guided = ownp + fill
    # per changed file case
    for f in changed:
        fu = {u for u in allu if u[0] == f}
        fo = {u for t in own for u in units(t) if u[0] == f}
        has_own = any(f in dist[t].get('enters', []) or (dist[t].get('hops') == 0 and dist[t].get('from') == f) for t in own)
        case = 'unreached' if not fu else ('no own test' if not has_own else ('own covers' if fu <= fo else 'gap'))
        tot['file: ' + case] += 1
        if case == 'no own test':
            nearest = min((hops(t) for t in tests if any(u[0] == f for u in units(t))), default=None)
            tot['no own test: nearest hop %s' % nearest] += 1
            if not any(any(u[0] == f for u in units(t)) for t in loop): tot['no own test: loop runs none for it'] += 1
            if not any(any(u[0] == f for u in units(t)) for t in near): tot['no own test: near runs none for it'] += 1
            if not any(any(u[0] == f for u in units(t)) for t in guided): tot['no own test: guided runs none for it'] += 1
    cov = lambda ts: set().union(*[units(t) for t in ts]) if ts else set()
    ms = lambda ts: sum(price(t) for t in ts)
    r = dict(commit=name[:-5], selected=len(tests), units=len(allu), loop=len(loop), near=len(near), guided=len(guided),
             loop_ms=ms(loop), near_ms=ms(near), guided_ms=ms(guided),
             loop_cov=len(cov(loop)), near_cov=len(cov(near)), guided_cov=len(cov(guided)), all_ms=ms(tests))
    rows.append(r)
    for k in ('selected', 'units', 'loop', 'near', 'guided', 'loop_ms', 'near_ms', 'guided_ms', 'loop_cov', 'near_cov', 'guided_cov', 'all_ms'):
        tot[k] += r[k]
    tot['commits'] += 1
    if r['guided_cov'] > r['near_cov']: tot['guided enters more than near'] += 1
    if r['guided_cov'] < r['near_cov']: tot['guided enters less than near'] += 1
    if r['guided'] < r['near']: tot['guided runs fewer than near'] += 1
    if r['guided'] == r['near']: tot['guided runs as many as near'] += 1
    if r['guided'] > r['near']: tot['guided runs more than near'] += 1
    if r['guided_cov'] < r['units']: tot['guided leaves regions (budget)'] += r['units'] - r['guided_cov']
    if r['guided_cov'] > r['loop_cov']: tot['guided enters more than loop'] += 1

for k, v in sorted(tot.items()): print(f'{k}: {v}')
json.dump(rows, open(os.path.join(d, '..', os.path.basename(d.rstrip('/')) + '-rows.json'), 'w'), indent=1)
```

</details>

<details><summary><code>guided-replay.mjs</code></summary>

```js
// node guided-replay.mjs <corpus> <suite> <rows.json> <out.json>
// For each commit in rows: apply its source change reversed onto HEAD, ask selectSuite with a 15 s budget, restore.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
const W = process.env.VA_CHECKOUT;
const { selectSuite } = await import(`${W}/packages/cli/dist/commands/select-command.js`);
const [root, suite, rowsFile, out] = process.argv.slice(2);
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 });
process.chdir(root);
const rows = JSON.parse(readFileSync(rowsFile, 'utf8'));
const SOURCE = /\.(ts|tsx|js|jsx|mjs|cjs)$/, TEST = /(\.test\.|\.spec\.|__tests__|__mocks__|\/test\/|\.d\.ts$|\.snap$)/;
const results = [];
for (const row of rows) {
  const c = row.commit;
  const files = git('diff', '--name-only', `${c}^`, c).split('\n').filter((f) => SOURCE.test(f) && !TEST.test(f));
  const patch = git('diff', c, `${c}^`, '--', ...files);
  try { execFileSync('git', ['apply'], { cwd: root, input: patch }); } catch { git('checkout', '-q', '--', '.'); continue; }
  const started = performance.now();
  let reading;
  try { reading = await selectSuite({ root, suite, since: 'HEAD', budget: 15 }); }
  finally { git('checkout', '-q', '--', ...files); }
  const ms = performance.now() - started;
  const skip = new Set(reading.skip);
  const whole = reading.reading?.narrowing?.whole ?? [];
  results.push({ commit: c, ran: whole.length - skip.size, sim: row.guided, notes: reading.notes.filter((n) => /BUDGET|own tests entered/.test(n)), ms: Math.round(ms) });
  console.log(c, whole.length - skip.size, row.guided, Math.round(ms));
}
writeFileSync(out, JSON.stringify(results, null, 1));
```

</details>
