import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { OperatorError } from './exit.js';
import { parseArgs } from './parse.js';

function refusal(argv: readonly string[]): string {
  try {
    parseArgs(argv);
  } catch (error) {
    if (error instanceof OperatorError) return error.message;
    throw error;
  }
  throw new Error(`expected ${argv.join(' ')} to be refused`);
}

describe('comment and report flags for a reviewer away from a checkout', () => {
  it('takes --to-accept on comment, and drops an empty one', () => {
    expect(parseArgs(['comment', '--to-accept', 'dispatch **variance** with accept'])).toEqual({
      command: 'comment',
      config: resolve('variance.config.json'),
      toAccept: 'dispatch **variance** with accept',
      reports: [],
    });

    // The action passes the input through whether or not it was set.
    expect(parseArgs(['comment', '--to-accept', ''])).not.toHaveProperty('toAccept');
  });

  it('takes --image-root on comment, and drops an empty one', () => {
    expect(parseArgs(['comment', '--image-root', 'https://example.invalid/raw/abc'])).toMatchObject({
      imageRoot: 'https://example.invalid/raw/abc',
    });
    expect(parseArgs(['comment', '--image-root', ''])).not.toHaveProperty('imageRoot');
  });

  it('takes --edits-file on comment, and drops an empty one', () => {
    expect(parseArgs(['comment', '--edits-file', 'edits.json'])).toMatchObject({ editsFile: 'edits.json' });
    expect(parseArgs(['comment', '--edits-file', ''])).not.toHaveProperty('editsFile');
  });

  it('takes --diff beside --edits-file, drops an empty one, and refuses it alone', () => {
    expect(parseArgs(['comment', '--edits-file', 'edits.json', '--diff', 'pull.diff'])).toMatchObject({ diff: 'pull.diff' });
    expect(parseArgs(['comment', '--diff', ''])).not.toHaveProperty('diff');
    expect(refusal(['comment', '--diff', 'pull.diff'])).toContain('add --edits-file or drop --diff');
  });

  it('takes --lost-baselines on comment, and drops an empty one', () => {
    expect(parseArgs(['comment', '--lost-baselines', 'the cache returned none'])).toMatchObject({ lostBaselines: 'the cache returned none' });
    expect(parseArgs(['comment', '--lost-baselines', ''])).not.toHaveProperty('lostBaselines');
  });

  it.each([
    ['--marker', 'takes no other flag'],
    ['--cleared', 'takes --by alone'],
  ])('refuses every other flag and a report beside %s, which reads the config alone', (print, why) => {
    for (const beside of ['a.json', '--did-not-run', '--body-file=out.md', '--run-url=u', '--to-accept=x', '--lost-baselines=x', '--image-root=y', '--edits-file=e.json', '--diff=p.diff']) {
      expect(refusal(['comment', print, ...beside.split('=')])).toContain(why);
    }
  });

  it('takes --by beside --cleared, drops an empty one, and refuses it anywhere else', () => {
    expect(parseArgs(['comment', '--cleared', '--by', 'ana'])).toMatchObject({ print: 'cleared', by: 'ana' });
    expect(parseArgs(['comment', '--cleared', '--by', ''])).not.toHaveProperty('by');
    for (const beside of [[], ['--marker'], ['--did-not-run']]) {
      expect(refusal(['comment', ...beside, '--by', 'ana'])).toContain('--by');
    }
  });

  it('takes --run-url beside --did-not-run, and refuses a report or another body there', () => {
    expect(parseArgs(['comment', '--did-not-run', '--run-url', 'https://ci/1'])).toMatchObject({
      print: 'did-not-run',
      runUrl: 'https://ci/1',
    });
    for (const beside of ['a.json', '--cleared', '--marker', '--body-file=out.md', '--to-accept=x', '--lost-baselines=x', '--image-root=y', '--edits-file=e.json', '--diff=p.diff']) {
      expect(refusal(['comment', '--did-not-run', ...beside.split('=')])).toMatch(/--run-url alone|--by alone|takes no other flag/);
    }
  });

  it('takes the docket flags on comment, and drops an empty --run-url', () => {
    expect(parseArgs(['comment', '--body-file', 'out.md', '--run-url', 'https://ci/1'])).toEqual({
      command: 'comment',
      config: resolve('variance.config.json'),
      bodyFile: 'out.md',
      runUrl: 'https://ci/1',
      reports: [],
    });

    // A workflow that published nothing passes `--run-url ""`, and a comment
    // linking to `''` is worse than one linking nowhere.
    expect(parseArgs(['comment', '--run-url', ''])).toEqual({
      command: 'comment',
      config: resolve('variance.config.json'),
      reports: [],
    });
  });

  it('takes --embed-images with the HTML page, and refuses it anywhere else', () => {
    expect(parseArgs(['report', '--format', 'html', '--embed-images'])).toMatchObject({
      command: 'report',
      format: 'html',
      embedImages: true,
    });
    expect(refusal(['report', '--embed-images'])).toContain('add --format html');
  });
});
