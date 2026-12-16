import { expect, it } from 'vitest';
import { parseArgs } from './parse.js';

const asked = (...args: string[]) => () => parseArgs(['culprit', ...args]);

it('takes a run, its records and a command with a place for the failing files', () => {
  expect(asked('--run', '9', '--records', 'shard-*', '--setup', 'yarn install', '--', 'vitest', 'run', '{files}')()).toEqual({
    command: 'culprit', id: '9', records: 'shard-*', setup: 'yarn install', run: ['vitest', 'run', '{files}'],
  });
});

it('refuses {files} without the records that fill it, and the records without a place for them', () => {
  expect(asked('--run', '9', '--', 'vitest', 'run', '{files}')).toThrow('`culprit` needs --records for `{files}`');
  expect(asked('--run', '9', '--records', 'shard-*', '--', 'vitest', 'run')).toThrow('has no `{files}` argument');
});

it('refuses an ask with no run or no command', () => {
  expect(asked('--', 'cargo', 'test')).toThrow('needs --run');
  expect(asked('--run', '9')).toThrow('needs a command that runs the tests');
});
