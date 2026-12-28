import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { withTestSelection } from '@variance-authority/sense/vitest';
import { defineConfig } from 'vitest/config';
import { BaseSequencer, type TestSpecification } from 'vitest/node';

const root = fileURLToPath(new URL('.', import.meta.url));
const source = resolve(root, 'src');
const coverageFile = process.env['VARIANCE_AUTHORITY_COVERAGE'];
if (coverageFile === undefined) throw new Error('VARIANCE_AUTHORITY_COVERAGE is required');

// In a shared worker, let a consumer load the setup module before delta runs.
class ConsumersFirst extends BaseSequencer {
  override async sort(files: TestSpecification[]): Promise<TestSpecification[]> {
    const delta = resolve(root, 'test/delta.case.ts');
    return [...files].sort((a, b) => Number(a.moduleId === delta) - Number(b.moduleId === delta));
  }
}

export default withTestSelection(
  defineConfig({
    root,
    test: {
      include: ['test/*.case.ts'],
      environment: 'node',
      ...(process.argv.includes('--no-isolate') ? { sequence: { sequencer: ConsumersFirst } } : {}),
      setupFiles: ['test/setup.ts'],
    },
  }),
  {
    coverageFile,
    include: (file) => file.startsWith(source),
  },
);
