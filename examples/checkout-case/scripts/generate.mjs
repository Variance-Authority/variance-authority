// Regenerates artifacts/*.txt: the output each landing-page terminal shows.
// It builds a throwaway git repository under .work/ from src/, gives it a
// short mainline history, records one Vitest run through the selection seam,
// and runs the real `variance` commands against it. Nothing here is written
// by hand: a committed artifact differs from a fresh run only if the product
// changed.
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(dirname(fileURLToPath(import.meta.url)));
const repoRoot = join(here, '..', '..');
const work = join(here, '.work');
const shop = join(work, 'shop');
const neighbour = join(work, 'shop-coupons');
const artifacts = join(here, 'artifacts');
const variance = join(repoRoot, 'packages', 'cli', 'dist', 'variance');
const vitest = join(repoRoot, 'node_modules', 'vitest', 'vitest.mjs');

const day = (n) => `2026-11-${String(n).padStart(2, '0')}T10:00:00Z`;
const run = (cmd, args, { cwd = shop, env = {}, date, allowFail = false } = {}) => {
  const dated = date ? { GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date } : {};
  try {
    return execFileSync(cmd, args, {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, ...dated, ...env, FORCE_COLOR: '0', NO_COLOR: '1' },
    });
  } catch (error) {
    if (!allowFail) throw error;
    return `${error.stdout ?? ''}${error.stderr ?? ''}`;
  }
};
const git = (args, options) => run('git', args, options);
const commit = (message, n) => {
  git(['add', '-A']);
  git(['commit', '-q', '-m', message], { date: day(n) });
};
const edit = (file, from, to, root = shop) => {
  const path = join(root, file);
  const text = readFileSync(path, 'utf8');
  if (!text.includes(from)) throw new Error(`${file} does not contain ${from}`);
  writeFileSync(path, text.replace(from, to));
};

rmSync(work, { recursive: true, force: true });
mkdirSync(shop, { recursive: true });
cpSync(join(here, 'src'), join(shop, 'src'), { recursive: true });
writeFileSync(
  join(shop, 'package.json'),
  `${JSON.stringify({ name: 'shop', private: true, type: 'module' }, null, 2)}\n`,
);
writeFileSync(
  join(shop, 'vitest.config.ts'),
  [
    "import { defineConfig } from 'vitest/config';",
    "import { withTestSelection } from '@variance-authority/sense/vitest';",
    '',
    "export default withTestSelection(defineConfig({ test: { include: ['src/**/*.test.ts'] } }));",
    '',
  ].join('\n'),
);
writeFileSync(join(shop, 'variance.config.json'), `${JSON.stringify({ suites: { unit: { kind: 'unit' } } }, null, 2)}\n`);
writeFileSync(join(shop, '.gitignore'), 'node_modules\n');

git(['init', '-q', '-b', 'main']);
git(['config', 'user.name', 'Example']);
git(['config', 'user.email', 'example@example.invalid']);
commit('feat: checkout prices a cart', 1);

// A short mainline history around pricing, so the shop has the history a real
// checkout has: the commits each answer is measured against.
edit('src/pricing/coupons.ts', "HALF: { code: 'HALF', share: 0.5, minimumCents: 20_000 },", "HALF: { code: 'HALF', share: 0.5, minimumCents: 25_000 },");
commit('fix(pricing): HALF needs a larger cart', 20);
edit('src/pricing/apply-discount.ts', 'const discountCents = Math.round(subtotalCents * share);', 'const discountCents = Math.floor(subtotalCents * share);');
commit('fix(pricing): round discounts down', 24);
edit('src/pricing/apply-discount.ts', 'const discountCents = Math.floor(subtotalCents * share);', 'const discountCents = Math.round(subtotalCents * share);');
commit('revert(pricing): round discounts to the nearest cent', 26);
edit('src/receipt/receipt.ts', 'rows.push(`total  ${money(order.totalCents)}`);', 'rows.push(`total  ${money(order.totalCents)}`);\n  rows.push(\'thank you\');');
commit('feat(receipt): thank the customer', 27);
edit('src/receipt/receipt.ts', "\n  rows.push('thank you');", '');
commit('revert(receipt): no thank-you line', 28);

// The one rewrite: absolute paths into .work/ name this machine, so they are
// printed relative to the shop, as a reader's own checkout would show them.
const write = (name, command, raw) => {
  const output = raw.replaceAll(`${work}/`, '../');
  writeFileSync(join(artifacts, `${name}.txt`), `$ ${command}\n${output.trimEnd()}\n`);
  process.stdout.write(`--- ${name}\n$ ${command}\n${output}\n`);
};
const shown = (arg) => (/[\s']/.test(arg) ? `'${arg}'` : arg);
const ask = (name, args, options) =>
  write(name, `variance ${args.map(shown).join(' ')}`, run(variance, args, { allowFail: true, ...options }));

mkdirSync(artifacts, { recursive: true });

// Record one run: which test executed which lines.
run(process.execPath, [vitest, 'run'], { allowFail: false });
run(variance, ['index']);

// Orientation: the task's own word, before any edit.
ask('orientation', ['ask', 'search', '--query', 'discount']);

// Execution: the same test recorded passing, then failing after a coupon's
// minimum moved, and the two routes compared.
const couponTest = 'a coupon over its minimum takes its share off the total';
const recordStory = () =>
  run(process.execPath, [vitest, 'run', 'src/checkout/apply-coupon.test.ts', '-t', couponTest], {
    env: { VARIANCE_AUTHORITY_STORY: '1' },
    allowFail: true,
  });
recordStory();
recordStory();
edit('src/pricing/coupons.ts', "SAVE10: { code: 'SAVE10', share: 0.1, minimumCents: 5_000 },", "SAVE10: { code: 'SAVE10', share: 0.1, minimumCents: 15_000 },");
recordStory();
recordStory();
ask('execution', ['story', '--name', couponTest, '--compare', 'outcome']);
git(['checkout', '--', 'src/pricing/coupons.ts']);

// A mainline the repository-level questions measure from.
git(['init', '-q', '--bare', join(work, 'origin.git')], { cwd: work });
git(['remote', 'add', 'origin', join(work, 'origin.git')]);
git(['push', '-q', 'origin', 'main']);
git(['remote', 'set-head', 'origin', 'main']);

// Change: an edit to applyDiscount, measured against the recorded run.
edit('src/pricing/apply-discount.ts', 'const share = Math.min(coupon.share, policy.maxCouponShare);', 'const share = Math.min(coupon.share, policy.maxCouponShare, 0.4);');
ask('change', ['covering', '--since', 'HEAD']);

// Coordination: a neighbouring worktree edits the same line.
git(['worktree', 'add', '-q', neighbour, '-b', 'coupons']);
edit('src/pricing/apply-discount.ts', 'const share = Math.min(coupon.share, policy.maxCouponShare);', 'const share = Math.min(coupon.share, policy.maxCouponShare, 0.3);', neighbour);
ask('coordination', ['ask', 'concurrent']);
