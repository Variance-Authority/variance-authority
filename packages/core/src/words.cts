/**
 * Text typed at a command line, split into words the way a POSIX shell does:
 * whitespace separates words, single quotes keep everything as written, double
 * quotes take a backslash before `"` or `\`, and a backslash outside quotes
 * makes the next character literal, or joins the next line on. Nothing is
 * expanded.
 *
 * `ends` is what ends a word outside quotes. A caller that reads a whole shell
 * line, and not one command, adds the shell's operators to it.
 *
 * CommonJS, because a recorder reads commands inside Jest, which cannot
 * `require` an ES module.
 */
function wordsOf(text: string, ends: RegExp = /\s/): readonly string[] {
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

export = { wordsOf };
