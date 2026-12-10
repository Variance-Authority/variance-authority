// node reach.mjs <clones> <outdir> [id...] : for each Jest, Rstest and Playwright pair, record, then ask `variance proves` as a user types it.
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs'; import { join } from 'node:path';
import { capped } from './capped.mjs';
const [clones, out, ...only] = process.argv.slice(2);
const dir = join(out, 'reach'); mkdirSync(dir, { recursive: true });
const jest = (project, id, test, source, env) => ({ runner: 'jest', project, id, test, source, env: { NODE_OPTIONS: '--no-async-context-frame', ...env }, run: ['node_modules/.bin/jest', '--config', 'jest.variance.config.mjs', test] });
const rstest = (project, id, test, source, pkg = '.') => ({ runner: 'rstest', project, id, test, source, env: {}, run: ['sh', '-c', `at=$PWD && cd ${pkg} && "$at/node_modules/.bin/rstest" run --config rstest.variance.config.ts ${pkg === '.' ? test : test.slice(pkg.length + 1)}`] });
const pw = (project, id, test, source, config, env, more = []) => ({ runner: 'playwright', project, id, test, source, env, run: ['node_modules/.bin/playwright', 'test', '--config', config, ...more, test] });
const P = 'packages/lexical-playground/__tests__/e2e', D = 'packages/plugin-dts', C = 'packages/core/src';
export const PAIRS = [
  jest('rhf', 'errorMessage', 'src/__tests__/errorMessage.test.tsx', 'src/errorMessage.tsx', { TEST_ENV: 'web' }),
  jest('rhf', 'useFormState', 'src/__tests__/useFormState.test.tsx', 'src/useFormState.ts', { TEST_ENV: 'web' }),
  jest('rhf', 'getDirtyFields', 'src/__tests__/logic/getDirtyFields.test.ts', 'src/logic/getDirtyFields.ts', { TEST_ENV: 'web' }),
  jest('bsky', 'feedback', 'src/screens/Atmosphere/__tests__/feedback.test.ts', 'src/screens/Atmosphere/feedback.tsx', { NODE_ENV: 'test' }),
  jest('bsky', 'useAtmosphereLike', 'src/components/atmosphere/Likes/__tests__/useAtmosphereLike.test.tsx', 'src/components/atmosphere/Likes/useAtmosphereLike.ts', { NODE_ENV: 'test' }),
  jest('bsky', 'analytics', 'src/analytics/index.test.tsx', 'src/analytics/index.tsx', { NODE_ENV: 'test' }),
  rstest('rslib', 'backend', `${D}/tests/backend.test.ts`, `${D}/src/backend.ts`, D),
  rstest('rslib', 'syntax', 'packages/core/tests/syntax.test.ts', 'packages/core/src/utils/syntax.ts', 'packages/core'),
  rstest('rslib', 'ts7Executable', `${D}/tests/ts7Executable.test.ts`, `${D}/src/ts7Executable.ts`, D),
  rstest('rspress', 'walk', `${C}/node/auto-nav-sidebar/walk.test.ts`, `${C}/node/auto-nav-sidebar/walk.ts`),
  rstest('rspress', 'Tag', `${C}/theme/components/Tag/index.test.tsx`, `${C}/theme/components/Tag/index.tsx`),
  rstest('rspress', 'OverviewGroup', `${C}/theme/components/OverviewGroup/index.test.tsx`, `${C}/theme/components/OverviewGroup/index.tsx`),
  ...['reset', 'watchUseFieldArray', 'customSchemaValidation'].map((n) => pw('rhf', `e2e-${n}`, `e2e/${n}.spec.ts`, undefined, 'playwright.variance.config.ts', {})),
  ...[['ElementFormat', 'ElementFormat'], ['TablesHTMLCopyAndPaste', 'CopyAndPaste/html/TablesHTMLCopyAndPaste'], ['ListsCopyAndPaste', 'CopyAndPaste/lexical/ListsCopyAndPaste']].map(([id, n]) => pw('lexical', id, `${P}/${n}.spec.mjs`, undefined, 'playwright.variance.config.mjs', { E2E_BROWSER: 'chromium' }, ['--project=chromium'])),
];
for (const p of PAIRS) {
  if (only.length > 0 && !only.includes(`${p.project}/${p.id}`)) continue;
  const root = join(clones, p.project), name = join(dir, `${p.project}-${p.id}`), options = { cwd: root, env: p.env };
  const record = await capped(p.run, options); writeFileSync(`${name}.record.txt`, record.out); delete record.out;
  const ask = await capped(['node_modules/@variance-authority/cli/dist/variance', 'proves', '--file', p.test, ...(p.source ? ['--source', p.source] : []), '--', ...p.run], options);
  writeFileSync(`${name}.ask.txt`, ask.out); const head = ask.out.slice(0, 500); delete ask.out;
  const row = { runner: p.runner, project: p.project, id: p.id, test: p.test, source: p.source, record, ask, head };
  appendFileSync(join(out, 'reach.jsonl'), `${JSON.stringify(row)}\n`); console.log(JSON.stringify(row));
}
