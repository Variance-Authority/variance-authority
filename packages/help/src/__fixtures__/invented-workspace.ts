import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { vi } from 'vitest';
import { updateSourceIndex } from '@variance-authority/sense/published';
import type { FixturePackage } from './invented-packages.js';
import { refreshDependencyLexicon } from '../dependency-lexicon.js';

// compass: variance-authority.report.agent-surface

/**
 * A checkout of INVENTED packages: a checkout whose one workspace declares `declared` and whose `node_modules`
 * holds each of `packages` as it publishes itself, indexed and refreshed the way
 * `variance index` does. Points the cache at a directory of its own, until
 * `vi.unstubAllEnvs()`. `own` adds
 * source files of the checkout's own, by path.
 */
export async function inventedWorkspace(packages: readonly FixturePackage[], declared: readonly string[],
  own: Readonly<Record<string, string>> = {}): Promise<string> {
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-jobs-cache-')));
  const root = mkdtempSync(join(tmpdir(), 'va-jobs-fixture-'));
  execFileSync('git', ['init', '--quiet', root]);
  const files: Record<string, string> = {
    'package.json': JSON.stringify({ name: 'fixture', dependencies: Object.fromEntries(declared.map((name) => [name, '1.0.0'])) }),
    'src/index.ts': 'export const fixture = 1;\n',
    ...own,
  };
  for (const item of packages) {
    const base = `node_modules/${item.name}`;
    files[`${base}/package.json`] = JSON.stringify({ name: item.name, version: '1.0.0', description: item.description, keywords: item.keywords, types: 'index.d.ts' });
    files[`${base}/index.d.ts`] = Object.entries(item.names ?? {}).map(([name, doc]) => `/** ${doc} */\nexport declare function ${name}(): void;\n`).join('') || 'export {};\n';
    if (item.headings !== undefined) files[`${base}/README.md`] = item.headings.map((heading) => `## ${heading}\n`).join('\n');
  }
  for (const [path, value] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), value);
  }
  execFileSync('git', ['add', '-f', '.'], { cwd: root });
  await updateSourceIndex(root);
  await refreshDependencyLexicon(root);
  return root;
}
