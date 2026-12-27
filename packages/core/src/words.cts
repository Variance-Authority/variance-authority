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
function split(text: string, ends: RegExp): readonly string[] {
  const words: string[] = [];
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
      if (word !== undefined) words.push(word);
      word = undefined;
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
  if (word !== undefined) words.push(word);
  return words;
}

/** The words of one command. An operator is part of its word: `a|b` is a pattern `variance ask grep` takes unquoted. */
function wordsOf(command: string): readonly string[] {
  return split(command, /\s/);
}

/** The words of a whole shell line, which may hold several commands: an operator outside quotes ends a word too. */
function lineWordsOf(line: string): readonly string[] {
  return split(line, /[\s`;&|()<>]/);
}

/** Whether `word` is one JavaScript identifier, in any script. */
function isIdentifier(word: string): boolean {
  return /^[\p{ID_Start}$_][\p{ID_Continue}$\u200C\u200D]*$/u.test(word);
}

export = { isIdentifier, lineWordsOf, wordsOf };
