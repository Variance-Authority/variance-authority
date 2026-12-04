import { resolve } from 'node:path';
import type { Page } from '@variance-authority/mcp/tools';
import { countOf, noPositionals, offsetOf, oneRecord, type Flags } from './args.js';
import { checkoutFile } from './checkout-file.js';
import { OperatorError } from './exit.js';
import type { CoveringFormat } from './commands/covering.js';
import type { ListedChange } from './commands/covering-since.js';

/** Where the answer is read from and how it is written, whichever was asked. */
export interface CoveringSource {
  readonly command: 'covering';
  /** Where the per-case execution index is. Defaults to where a recorded run puts it. */
  readonly execution?: string;
  /** The project root the run recorded against; defaults to the working directory. */
  readonly root: string;
  readonly format: CoveringFormat;
  /**
   * `--cases last|<test file>`: answer from those cases alone rather than the
   * whole suite — the run that wrote the index last, or every case of one file.
   */
  readonly cases?: string;
  /**
   * `--where <name>[=<value>]`, repeated: keep the cases that said every one.
   * A condition without a value holds for any value of the name.
   */
  readonly where?: readonly WhereCondition[];
  /**
   * `--read <name>[=<value>]`, repeated: keep the cases whose code read every
   * one, in the grammar of `--where`. The two filters stay separate: what a
   * case said never answers `--read`, and what its code read never answers
   * `--where`.
   */
  readonly read?: readonly WhereCondition[];
  /**
   * `--suite <name>`: the one declared suite whose record is read. Absent, a
   * repository that declares suites is read suite by suite.
   */
  readonly suite?: string;
  /** The held text already read, by a caller that asks the same question of every suite. */
  readonly held?: string;
  /**
   * `--limit` and `--offset`: the test files the text answer shows, ten from
   * the first when neither is said. Every row is still counted, and JSON
   * carries every one.
   */
  readonly page?: Page;
  /**
   * The flags the text answer was asked with, as typed, every one but
   * `--offset`: the next page is this question again at another offset, so
   * the answer can end with it spelled whole. Absent under JSON and refs,
   * which are not paged.
   */
  readonly asked?: readonly string[];
}

/** The test files a text answer shows when no page is asked: enough to pick from, few enough to read. */
export const FIRST_PAGE: Page = { offset: 0, limit: 10 };

/** One `--where` or `--read`: a name a case said or its code read, and the value it must have had, when one was given. */
export interface WhereCondition {
  readonly name: string;
  readonly value?: string;
}

/** A question about one piece of source. */
export interface CoveringAt extends CoveringSource {
  /** The source file the question is about, named from the repository root. */
  readonly file: string;
  /** `--line <n>`: one line of it. Alternative to `--function`. */
  readonly line?: number;
  /** `--line <a>-<b>`: a run of more than one line of it. Alternative to `--function`. */
  readonly lines?: { readonly startLine: number; readonly endLine: number };
  /**
   * `--function <name>`: one recorded function of it, or a scope that holds
   * recorded functions — a class holds its methods. Alternative to `--line`.
   */
  readonly function?: string;
  /**
   * `--at-distance <range>`: keep only witnesses within this many import hops.
   *
   * Hops from the file the question names to the test's own file, walked over
   * the import graph. A separate reading from the crossing that put the test in
   * the list, and a more expensive one, which is why it is a flag. The text as
   * typed, read by `parseAtDistance`.
   */
  readonly atDistance?: string;
  /** `--in-package`: keep only witnesses whose test file shares the subject's package. */
  readonly inPackage?: true;
  /**
   * `--hops`: measure import hops from the file to each test file whose cases
   * reached the line or function, and order the files nearest first. It reads
   * the file graph, which the plain question does not.
   */
  readonly hops?: true;
  /**
   * `--text <path>`: the text the file holds now, when it is not the file on
   * disk — `-` reads it from standard input, which is how an editor asks about
   * a buffer it has not saved. Line numbers are asked and answered in it.
   */
  readonly text?: string;
  readonly since?: undefined;
}

/** A question about everything a diff changed. */
export interface CoveringSince extends CoveringSource {
  /** `--since <ref>`: every region a diff against this ref changed. */
  readonly since: string;
  /** `--against <record>`: the base's case index, compared with this one region by region. */
  readonly against?: string;
  readonly file?: undefined;
}

export type ParsedCovering = CoveringAt | CoveringSince;

/** A `--since` question with its change read: it is read once, for every suite asked, before any of them is. */
export interface CoveringListed extends CoveringSince {
  readonly listed: ListedChange;
}

/**
 * Every region of whole files, read as a change is: each with its address, so
 * a caller joins one region across suites (`variance grow`). Never parsed; no
 * diff is read, and what a change touched is the caller's to read beside it.
 */
export interface CoveringOver extends CoveringSource {
  readonly over: readonly string[];
  readonly since?: undefined;
  readonly file?: undefined;
}

/** A question as a record is asked it. */
export type CoveringQuestion = (CoveringAt | CoveringListed | CoveringOver) & {
  /** The record the answer reads, resolved once, so every reader of its snapshot reads that one. */
  readonly record?: string;
};

/**
 * `--line <n>` or `--line <a>-<b>`. A run of one line is that line, so the two
 * spellings of one question get one answer.
 */
function lineOrRange(raw: string): Pick<CoveringAt, 'line'> | Required<Pick<CoveringAt, 'lines'>> {
  const [first, last = first, ...more] = raw.split('-');
  const startLine = Number(first);
  const endLine = Number(last);
  if (more.length > 0 || ![startLine, endLine].every((one) => Number.isInteger(one) && one >= 1)) {
    throw new OperatorError(`--line takes a positive integer or a range of two, \`<a>-<b>\`, not \`${raw}\``);
  }
  if (endLine < startLine) {
    throw new OperatorError(`--line ${raw} runs backwards; a range is \`<first>-<last>\`, as \`${endLine}-${startLine}\`.`);
  }
  return startLine === endLine ? { line: startLine } : { lines: { startLine, endLine } };
}

/**
 * Parse the question a person or an agent asks about one piece of source.
 *
 * One of `--file` and `--since` is required and neither coordinate is, which is
 * the one place this parser is looser than its neighbours. A file alone is a
 * real question — *what does the suite claim about this module* — and it is
 * answered as one page of its test files, so there is no shape in which the
 * missing flag turns into a dump. A file is the question; a line narrows it.
 *
 * `--line` and `--function` are alternatives rather than a filter pair. Given
 * both, the honest answer would be the tests that reached the line *and* the
 * function, which is the line's answer with a longer command line — so the
 * second flag is refused rather than ignored.
 *
 * `--since <ref>` is the third alternative: a diff is
 * a wider target than a line, not a different question, so it takes the place of
 * `--file` rather than filtering it. Combined with any of the other three it is
 * refused — a diff already names its own files, and a `--file` beside it would
 * either agree and say nothing or disagree and silently answer about one of them.
 *
 * `--at-distance` and `--in-package` are not a fourth question but a narrowing
 * of the answer to the first three: the witnesses stay the witnesses, and what
 * changes is how many of them are printed. Both need one origin to measure
 * from, so both are refused beside `--since`.
 */
export function parseCoveringArgs(flags: Flags): ParsedCovering {
  noPositionals(flags.positionals, 'covering');

  const since = flags.values.get('--since');
  const file = flags.values.get('--file');
  if (since !== undefined) {
    for (const other of ['--file', '--line', '--function', '--text'] as const) {
      if (flags.values.get(other) === undefined) continue;
      throw new OperatorError(
        `\`--since\` and \`${other}\` are alternatives. A diff names the files it changed, so ` +
          'asking it about one more is either the same question or a different one answered quietly.',
      );
    }
    for (const other of ['--at-distance', '--in-package', '--hops'] as const) {
      if (!flags.present.has(other)) continue;
      throw new OperatorError(
        `\`--since\` and \`${other}\` do not compose. A diff is many origins, so a test has a ` +
          'distance to each changed file and no single one to the change; ask a file or a line, ' +
          'which is one origin and has one answer.',
      );
    }
    for (const other of ['--limit', '--offset'] as const) {
      if (flags.values.get(other) === undefined) continue;
      throw new OperatorError(
        `\`--since\` and \`${other}\` do not compose. A diff is answered per changed region, ` +
          'not as a page of test files; ask a file or a line to page its test files.',
      );
    }
    const against = flags.values.get('--against');
    if (against === '') throw new OperatorError('`--against` takes the case index the base recorded.');
    return { ...executionAnd(flags), since, ...(against === undefined ? {} : { against }) };
  }
  if (flags.values.get('--against') !== undefined) {
    throw new OperatorError(
      '`--against` compares two records of one change, so it takes `--since <ref>`; ' +
        '`--cases last` compares the last run with the one before it without it.',
    );
  }

  if (file === undefined || file === '') {
    throw new OperatorError(
      'covering needs `--file <path>` to ask about. Without one there is no question: the whole ' +
        'index is every test you have, which is the list you already had.',
    );
  }

  const raw = flags.values.get('--line');
  const functionName = flags.values.get('--function');
  if (raw !== undefined && functionName !== undefined) {
    throw new OperatorError(
      '`--line` and `--function` are alternatives; a line already sits inside a function, so ' +
        'giving both asks the narrower of the two questions twice.',
    );
  }

  const asked = raw === undefined ? undefined : lineOrRange(raw);
  const line = asked === undefined || 'lines' in asked ? undefined : asked.line;
  const lines = asked !== undefined && 'lines' in asked ? asked.lines : undefined;

  const atDistance = flags.values.get('--at-distance');
  const text = flags.values.get('--text');
  if (flags.present.has('--hops') && asked === undefined && functionName === undefined) {
    throw new OperatorError(
      '`--hops` measures how far each test file whose cases reached a line or function is from ' +
        'it, so it takes `--line` or `--function`; a whole file is answered by its test files, ' +
        'ranked by the cases that called into it.',
    );
  }

  const source = executionAnd(flags);
  return {
    ...source,
    file: checkoutFile(source.root, file, '--file'),
    ...(line === undefined ? {} : { line }),
    ...(lines === undefined ? {} : { lines }),
    ...(functionName === undefined ? {} : { function: functionName }),
    ...(atDistance === undefined ? {} : { atDistance }),
    ...(flags.present.has('--in-package') ? { inPackage: true as const } : {}),
    ...(flags.present.has('--hops') ? { hops: true as const } : {}),
    ...(text === undefined ? {} : { text }),
  };
}

/** Where to read the index, where the run was rooted, and how to write the answer. */
function executionAnd(flags: Flags): CoveringSource {
  const format = flags.values.get('--format') ?? 'text';
  if (format !== 'text' && format !== 'refs' && format !== 'json') {
    throw new OperatorError(`--format must be text, refs or json, not \`${format}\``);
  }
  for (const other of ['--limit', '--offset'] as const) {
    if (format === 'text' || flags.values.get(other) === undefined) continue;
    throw new OperatorError(
      `\`--format ${format}\` and \`${other}\` do not compose. It names every case, ` +
        'not a page of test files; ask the text answer to page its test files.',
    );
  }
  const execution = flags.values.get('--execution');
  const cases = flags.values.get('--cases');
  if (cases === '') throw new OperatorError('`--cases` takes `last` or a test file.');
  const suite = flags.values.get('--suite');
  oneRecord(suite, execution, '--execution');
  const page = pageFrom(flags);
  const where = (flags.repeated.get('--where') ?? []).map((raw) => whereOf(raw, '--where'));
  const read = (flags.repeated.get('--read') ?? []).map((raw) => whereOf(raw, '--read'));
  return {
    command: 'covering',
    ...(execution === undefined ? {} : { execution: resolve(execution) }),
    ...(suite === undefined ? {} : { suite }),
    ...(cases === undefined ? {} : { cases }),
    ...(where.length === 0 ? {} : { where }),
    ...(read.length === 0 ? {} : { read }),
    ...(page === undefined ? {} : { page }),
    ...(format === 'text' ? { asked: askedFlags(flags) } : {}),
    root: resolve(flags.values.get('--root') ?? process.cwd()),
    format: format as CoveringFormat,
  };
}

/** Every flag given, in the order typed, with its values, `--offset` left out: the next page says its own. */
function askedFlags(flags: Flags): readonly string[] {
  return [...flags.present].filter((flag) => flag !== '--offset').flatMap((flag) => {
    const values = flags.repeated.get(flag) ?? [flags.values.get(flag)];
    return values.flatMap((value) => (value === undefined ? [flag] : [flag, value]));
  });
}

/**
 * `--limit` and `--offset` as every paged command reads them (`args.ts`),
 * absent when neither is said. Not `pageOf`: this module loads with every
 * command, and the paging owner's package must load only with `covering`.
 */
function pageFrom(flags: Flags): Page | undefined {
  const limit = countOf(flags.values.get('--limit'), 'test files to show');
  const offset = offsetOf(flags.values.get('--offset'));
  if (limit === undefined && offset === undefined) return undefined;
  return { offset: offset ?? FIRST_PAGE.offset, limit: limit ?? FIRST_PAGE.limit };
}

/**
 * `network:api=mocked` is a name and a value, `network:api` a name said with any
 * value, and `network` any key said under the dimension.
 */
function whereOf(raw: string, flag: '--read' | '--where'): WhereCondition {
  const equals = raw.indexOf('=');
  const name = equals === -1 ? raw : raw.slice(0, equals);
  if (name === '') {
    throw new OperatorError(`\`${flag}\` takes a dimension or a ${flag === '--read' ? 'read' : 'precondition'}'s \`dimension:key\`, and a value after \`=\` when one matters, not \`${raw}\`.`);
  }
  return equals === -1 ? { name } : { name, value: raw.slice(equals + 1) };
}
