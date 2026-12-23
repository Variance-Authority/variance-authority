import { wordsOf } from '@variance-authority/core/words';
import { verbOf } from '@variance-authority/mcp/tools';
import { messageOf } from '../config-values.js';
import { OperatorError } from '../exit.js';
import { parseArgs } from '../parse.js';
import { flagged } from './ask-flagged.js';
import { QUESTIONS, inputFor, questionFor, wordless } from './asking.js';

/**
 * The questions `variance ask intersection` crosses, read off the words after
 * it: each is one argument, typed in quotes the way it would be asked alone,
 * and read by the same parser and catalogue that would have read it alone. A
 * question asked inside an intersection is never spelled differently from one
 * asked outside it.
 *
 * What asks for a new generation — `--changed-file`, `--taint-file` —
 * is said once, for the intersection, because every question is answered over
 * one reading. A question carrying one is refused rather than read as though
 * it narrowed that question alone.
 */

/** Flags that mean something about the reading or the answer, never about one question. */
const OUTSIDE = ['--changed-file', '--taint-file', '--format', '--at', '--claims', '--config'];

/** The questions whose answer is a set of files, as they are typed. */
const crossable = (): string =>
  QUESTIONS.filter((question) => question.source?.files !== undefined && verbOf(question.tool) !== 'intersection').map((question) => verbOf(question.tool)).join(', ');

/** One question, parsed as `variance ask` would parse it alone. */
function parsedQuestion(
  text: string,
  at: number,
  ignore: (message: string) => void,
): { readonly question: string; readonly input: Readonly<Record<string, unknown>> } {
  let words: readonly string[];
  try {
    words = wordsOf(text);
  } catch (error) {
    throw new OperatorError(`question ${at}: ${messageOf(error)}`, { cause: error });
  }
  try {
    const outside = words.find((word) => OUTSIDE.includes(word));
    if (outside !== undefined) {
      throw new OperatorError(`\`${outside}\` is said once, after \`intersection\` and outside the quotes, not inside one question`);
    }
    const parsed = parseArgs(['ask', ...words]);
    if (parsed.command !== 'ask' || parsed.question === undefined) throw new OperatorError('a question names what it asks: `symbol --name selectBalance`');
    const tool = questionFor(parsed.question).source;
    if (tool === undefined) throw new OperatorError(`\`${parsed.question}\` is about a run, not the source`);
    // A question with nothing to cross is refused before its words, so a
    // nested `intersection` reads as what it is rather than as stray quotes.
    if (parsed.question === 'intersection') throw new OperatorError('`intersection` is not crossed inside another; list its questions in this one instead');
    if (tool.files === undefined) throw new OperatorError(`\`${parsed.question}\` answers no set of files; the questions that do: ${crossable()}`);
    const unknown = wordless(tool, parsed.unknown, parsed.reports);
    const told = (message: string): void => ignore(`question ${at}, \`${text}\`: ${message}`);
    return { question: parsed.question, input: inputFor(tool, flagged(parsed), told, unknown) };
  } catch (error) {
    throw new OperatorError(`question ${at}, \`${text}\`: ${messageOf(error)}`, { cause: error });
  }
}

/** The input `intersection` is run with: its questions, in the order typed, and its own `--limit` and `--offset`. */
export function intersectionInput(
  reports: readonly string[],
  page: { readonly limit?: number | undefined; readonly offset?: number | undefined },
  ignore: (message: string) => void,
): Readonly<Record<string, unknown>> {
  return {
    questions: reports.map((text, at) => parsedQuestion(text, at + 1, ignore)),
    ...(page.limit === undefined ? {} : { limit: page.limit }),
    ...(page.offset === undefined ? {} : { offset: page.offset }),
  };
}
