import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { declaredSuites } from '@variance-authority/sense/test-selection';
import { withTestSelection } from '@variance-authority/sense/vitest';

// Two projects that both run `test/projects.case.ts`: only the second checks what it reads, and it retries, so the shared runs repeat the first's copy alone.
const root = fileURLToPath(new URL('.', import.meta.url));
const source = resolve(root, 'src');
const suite = declaredSuites(resolve(root, '../../../../..'))?.[0]?.name;
const options = { ...(suite === undefined ? {} : { suite }), include: (file: string) => file.startsWith(source) };
const project = (name: string, env: Record<string, string>, retry = 0) =>
  withTestSelection({ root, test: { name, env, retry, include: ['test/projects.case.ts'], environment: 'node' } }, options);

export default withTestSelection({ root, test: { projects: [project('loose', {}), project('strict', { FIXTURE_CHECKS: '1' }, 1)] } }, options);
