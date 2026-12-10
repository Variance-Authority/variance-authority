/// <depends path="../shop/checkout/apply-coupon.test.ts" />
/// <depends path="../shop/checkout/cart.test.ts" />
/// <depends path="../shop/checkout/cart.ts" />
/// <depends path="../shop/checkout/checkout.ts" />
/// <depends path="../shop/pricing/apply-discount.ts" />
/// <depends path="../shop/pricing/coupons.ts" />
/// <depends path="../shop/pricing/policy.test.ts" />
/// <depends path="../shop/pricing/policy.ts" />
/// <depends path="../shop/receipt/receipt.test.ts" />
/// <depends path="../shop/receipt/receipt.ts" />
// Runs the checkout case and returns each landing-page terminal: it builds a
// throwaway git repository under .work/ from shop/, gives it a short mainline
// history, records one Vitest run through the selection seam, and asks the
// real `variance` commands about it. Nothing here is written by hand.
import { execFileSync } from 'node:child_process';
import { chmodSync, cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(dirname(fileURLToPath(import.meta.url)));
const repoRoot = join(here, '..', '..');
// Each run builds in its own directory under .work/, so a test and a generate
// that run at once never delete each other's repository.
let work;
let shop;
let neighbour;
export const ARTIFACT_ROOT = join(here, 'artifacts');
const variance = join(repoRoot, 'packages', 'cli', 'dist', 'variance');
const vitest = join(repoRoot, 'node_modules', 'vitest', 'vitest.mjs');

// A test that runs this case is itself recorded: the shop's run must not
// inherit that recording's settings, or it writes into the wrong record.
// Git identity and config from the caller would change every commit hash.
const outer = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('VARIANCE_AUTHORITY_') && !name.startsWith('VITEST') && !name.startsWith('GIT_')));

const day = (n) => `2026-11-${String(n).padStart(2, '0')}T10:00:00Z`;
/** Runs a step of the case; a failing step stops the case. */
const run = (cmd, args, { cwd = shop, env = {}, date } = {}) => {
  const dated = date ? { GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date } : {};
  return execFileSync(cmd, args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...outer, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', ...dated, ...env, FORCE_COLOR: '0', NO_COLOR: '1' },
  });
};
/** Runs a command whose exit code is part of what it shows, and returns what it printed. */
const printed = (cmd, args, options) => {
  try {
    return run(cmd, args, options);
  } catch (error) {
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

/** Every terminal, by artifact name, as `$ command` and what it printed. */
export function runCheckoutCase() {
  mkdirSync(join(here, '.work'), { recursive: true });
  work = realpathSync(mkdtempSync(join(here, '.work', 'run-')));
  shop = join(work, 'shop');
  neighbour = join(work, 'shop-coupons');
  try {
    return build();
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

function build() {
  mkdirSync(shop, { recursive: true });
  cpSync(join(here, 'shop'), join(shop, 'src'), { recursive: true });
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
  const answers = {};
  const ask = (name, args, options) => {
    const command = `variance ${args.map((arg) => (/[^\w./:,=@-]/.test(arg) ? `'${arg}'` : arg)).join(' ')}`;
    const output = printed(variance, args, options).replaceAll(`${work}/`, '../');
    answers[name] = `$ ${command}\n${output.trimEnd()}\n`;
  };

  // Record one run: which test executed which lines.
  run(process.execPath, [vitest, 'run']);
  run(variance, ['index']);

  // Orientation: three sets at once, which no single grep answers — the code
  // that reaches the pricing policy through imports, mentions coupons, and is
  // not a test.
  ask('orientation', ['ask', 'discover', '--to', 'src/pricing/policy.ts', '--text', 'coupon', '--except-path', '\\.test\\.ts$']);

  // Execution: the same test recorded passing, then failing after a coupon's
  // minimum moved, and the two routes compared.
  const couponTest = 'a coupon over its minimum takes its share off the total';
  const recordStory = () =>
    printed(process.execPath, [vitest, 'run', 'src/checkout/apply-coupon.test.ts', '-t', couponTest], {
      env: { VARIANCE_AUTHORITY_STORY: '1' },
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

  // Coordination: a neighbouring worktree already edits the line the shop
  // plans to change, and the shop asks about that line before it edits it.
  const share = 'const share = Math.min(coupon.share, policy.maxCouponShare);';
  git(['worktree', 'add', '-q', neighbour, '-b', 'coupons']);
  edit('src/pricing/apply-discount.ts', share, 'const share = Math.min(coupon.share, policy.maxCouponShare, 0.3);', neighbour);
  // The origin is a local bare repository, so `gh` cannot list its pull
  // requests: an installed `gh` fails and a missing one is reported missing.
  // A `gh` that fails the way an installed one does gives every machine the
  // same line, until #1996 stops asking `gh` about an origin GitHub does not host.
  const bin = join(work, 'bin');
  mkdirSync(bin);
  writeFileSync(join(bin, 'gh'), '#!/bin/sh\nexit 1\n');
  chmodSync(join(bin, 'gh'), 0o755);
  ask('coordination', ['ask', 'concurrent', '--files', 'src/pricing/apply-discount.ts:21'], {
    env: { PATH: `${bin}:${process.env.PATH}` },
  });

  // Change: the planned edit to applyDiscount, measured against the recorded run.
  edit('src/pricing/apply-discount.ts', share, 'const share = Math.min(coupon.share, policy.maxCouponShare, 0.4);');
  ask('change', ['covering', '--since', 'HEAD']);
  return answers;
}
