import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { RunReport } from '@variance-authority/report';

const run = promisify(execFile);

export async function git(cwd: string, ...args: string[]): Promise<string> {
  return (await run('git', args, { cwd })).stdout.trim();
}

/** A run at `commit` that drew one component in one subject. */
export function reportOf(commit: string): RunReport {
  return {
    runVersion: 1,
    identity: { renderer: 'playwright-chromium', engine: 'chromium@131', platform: 'linux/x64', deviceScaleFactor: 1, fonts: [] },
    observations: [],
    run: { id: 'run-1', commit },
    composition: {
      subjects: ['page/footer'],
      components: [{
        component: 'TodoFooter',
        subjects: ['page/footer'],
        instances: 1,
        examples: ['page/footer'],
        within: [],
        createdBy: [],
        renders: [],
        tokens: [],
        variants: 1,
        renderings: 1,
      }],
    },
    lexicon: {
      version: 1,
      fields: ['components'],
      subjects: [{ subject: 'page/footer', boundaries: 1, terms: { components: ['TodoFooter'] } }],
    },
  } as unknown as RunReport;
}
