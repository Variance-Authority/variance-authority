/**
 * A configuration text that may hold comments and trailing commas, as
 * `jsonc.rs` reads it: `//`, `#` and `/* *\/` comments, a comma before a
 * closing bracket, and a byte order mark.
 */

// compass: variance-authority.reach

import { OperatorError } from './operator.js';

/** A string, matched first so that nothing inside one is taken for a comment or a comma, or a comment. One left open is no comment, so its slash is refused. */
const STRING_OR_COMMENT = /"(?:[^"\\]|\\.)*"?|(?:\/\/|#)[^\n]*|\/\*[^]*?\*\//gsu;
/** Two commas in a row are matched as one, and kept: the second is the error, and no trailing comma. */
const STRING_OR_TRAILING_COMMA = /"(?:[^"\\]|\\.)*"?|,\s*,|,(?=\s*[}\]])/gsu;

/** The value `text` holds, or a refusal that opens with `file`, the line and the column. */
export function jsoncOf(file: string, text: string): unknown {
  // Blanked, never cut, so that a position in what is parsed is a position in the file.
  const plain = text.replace(/^\uFEFF/u, '')
    .replace(STRING_OR_COMMENT, (one) => one.startsWith('"') ? one : one.replace(/[^\n]/g, ' '))
    .replace(STRING_OR_TRAILING_COMMA, (one) => one === ',' ? ' ' : one);
  try {
    return JSON.parse(plain);
  } catch (error) {
    const { message } = error as Error;
    const before = plain.slice(0, refusedAt(plain, message)).split('\n');
    // The engine quotes the text around the error, and a setting may hold a credential: so its error is no `cause` either.
    const said = message.replace(/(?: in JSON)? at position .*$|, (?:\.\.\.)?".*$/su, '');
    throw new OperatorError(`${file}:${before.length}:${before.at(-1)!.length + 1} is not valid JSON: ${said}`);
  }
}

/** Where `JSON.parse` stopped. It names no position for a token no value opens with: that is the end of the shortest start of the text refused the same way. */
function refusedAt(text: string, message: string): number {
  const named = / at position (\d+)/u.exec(message)?.[1];
  if (named !== undefined) return Number(named);
  const unexpected = 'Unexpected token';
  if (!message.startsWith(unexpected)) return text.length;
  let [read, refused] = [0, text.length];
  while (read + 1 < refused) {
    const middle = (read + refused) >> 1;
    try {
      JSON.parse(text.slice(0, middle));
      read = middle;
    } catch (error) {
      if ((error as Error).message.startsWith(unexpected)) refused = middle;
      else read = middle;
    }
  }

  return refused - 1;
}
