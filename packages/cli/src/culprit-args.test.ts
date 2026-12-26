import { expect, it } from 'vitest';
import { main } from './bin.js';
import { EXIT_OPERATOR } from './exit.js';
import { parseArgs } from './parse.js';

const asked = (...args: string[]) => () => parseArgs(['culprit', ...args]);

it('takes a run, its records and a command with a place for the failing files', () => {
  expect(asked('--run', '9', '--records', 'shard-*', '--setup', 'yarn install', '--', 'vitest', 'run', '{files}')()).toEqual({
    command: 'culprit', id: '9', records: 'shard-*', setup: 'yarn install', format: 'text', run: ['vitest', 'run', '{files}'],
  });
});

it('refuses {files} without the records that fill it, and the records without a place for them', () => {
  expect(asked('--run', '9', '--', 'vitest', 'run', '{files}')).toThrow('`culprit` needs --records for `{files}`');
  expect(asked('--run', '9', '--records', 'shard-*', '--', 'vitest', 'run')).toThrow('has no `{files}` argument');
});

it('takes the format of its answer, and refuses one it does not write', () => {
  expect(asked('--run', '9', '--format', 'json', '--', 'true')()).toMatchObject({ format: 'json' });
  expect(asked('--run', '9', '--format', 'yaml', '--', 'true')).toThrow('--format must be text or json, not `yaml`');
});

it('refuses an ask with no run or no command', () => {
  expect(asked('--', 'cargo', 'test')).toThrow('needs --run');
  expect(asked('--run', '9')).toThrow('needs a command that runs the tests');
});

it('exits 2 from the command line on a run that is neither an id nor a URL', async () => {
  let err = '';
  expect(await main(['culprit', '--run', 'latest', '--', 'true'], { out: () => {}, err: (text) => { err += text; } })).toBe(EXIT_OPERATOR);
  expect(err).toContain('--run');
});
