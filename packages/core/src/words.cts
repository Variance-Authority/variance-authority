/**
 * Text typed at a command line, split into words the way a POSIX shell does:
 * whitespace separates words, single quotes keep everything as written, double
 * quotes take a backslash before `"` or `\`, and a backslash outside quotes
 * makes the next character literal, or joins the next line on. Nothing is
 * expanded.
 *
 * CommonJS, because a recorder reads commands inside Jest, which cannot
 * `require` an ES module.
 */
function* tokens(text: string, ends: RegExp): Generator<{ readonly word: string } | { readonly end: string }> {
  let word: string | undefined;
  let quote: "'" | '"' | undefined;

  for (let at = 0; at < text.length; at += 1) {
    const char = text[at]!;
    if (quote === "'") {
      if (char === "'") quote = undefined;
      else word += char;
    } else if (quote === '"') {
      const next = text[at + 1];
      if (char === '"') quote = undefined;
      else if (char === '\\' && (next === '"' || next === '\\')) {
        word += next;
        at += 1;
      } else word += char;
    } else if (ends.test(char)) {
      if (word !== undefined) yield { word };
      word = undefined;
      yield { end: char };
    } else if (char === "'" || char === '"') {
      quote = char;
      word ??= '';
    } else if (char === '\\' && at + 1 < text.length) {
      if (text[at + 1] !== '\n') word = (word ?? '') + text[at + 1];
      at += 1;
    } else {
      word = (word ?? '') + char;
    }
  }

  if (quote !== undefined) throw new Error(`\`${text}\` opens a ${quote} quote and never closes it`);
  if (word !== undefined) yield { word };
}

function split(text: string, ends: RegExp): readonly string[] {
  return [...tokens(text, ends)].flatMap((token) => ('word' in token ? [token.word] : []));
}

/** The words of one command. An operator is part of its word: `a|b` is a pattern `variance ask grep` takes unquoted. */
function wordsOf(command: string): readonly string[] {
  return split(command, /\s/);
}

const LINE_ENDS = /[\s`;&|()<>]/;

/** The words of a whole shell line, which may hold several commands: an operator outside quotes ends a word too. */
function lineWordsOf(line: string): readonly string[] {
  return split(line, LINE_ENDS);
}

/**
 * The commands of a whole shell line, in the order written, each with its words
 * and whether another command's output is piped into it. A redirection is no
 * word of its command. Throws on a bracket, a backtick or a heredoc outside
 * quotes: what stands in one is not split here.
 */
function commandsOf(line: string): readonly { readonly words: readonly string[]; readonly piped: boolean }[] {
  const commands: { words: string[]; piped: boolean }[] = [];
  let [words, piped, redirected, heredoc]: [string[], boolean, boolean, boolean] = [[], false, false, false];
  let before = '';

  for (const token of tokens(line, LINE_ENDS)) {
    const end = 'end' in token ? token.end : '';
    if (/[`()]/.test(end) || (heredoc && 'word' in token)) throw new Error(`\`${line}\` holds a ${heredoc ? 'heredoc' : `\`${end}\` outside quotes`}, which is not read`);
    if ('word' in token) {
      if (!redirected) words.push(token.word);
      before = redirected ? '' : token.word;
      redirected = false;
      continue;
    }
    if (end === '<' || end === '>') {
      // `2>` names the stream it redirects.
      if (/^\d+$/.test(before)) words.pop();
      // A third `<` makes it a word given as input.
      heredoc = end === '<' && before === '<' && !heredoc;
      redirected = true;
    } else if (/[\n;&|]/.test(end) && !(end === '&' && /^[<>]$/.test(before))) {
      if (words.length > 0) {
        commands.push({ words, piped });
        piped = end === '|';
        // The second `|` of `||` takes the pipe back.
      } else if (end === '|') piped = false;
      words = [];
      redirected = false;
    }
    before = end;
  }

  return words.length > 0 ? [...commands, { words, piped }] : commands;
}

/** Whether `word` is one JavaScript identifier, in any script. */
function isIdentifier(word: string): boolean {
  return /^[\p{ID_Start}$_][\p{ID_Continue}$\u200C\u200D]*$/u.test(word);
}

export = { commandsOf, isIdentifier, lineWordsOf, wordsOf };
