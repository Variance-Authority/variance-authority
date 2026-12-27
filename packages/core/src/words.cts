/** One word as it is typed, its quotes gone, with what the shell would still put in place of a part of it. */
interface Word {
  readonly text: string;
  /** Holds a variable or a command, whose value the text does not say. */
  readonly variable?: true;
  /** Where in `text` its first glob or brace starts. */
  readonly glob?: number;
  /** Opens with a `~` that names a home. */
  readonly home?: true;
}

/**
 * Text typed at a command line, split into words the way a POSIX shell does:
 * whitespace separates words, single quotes keep everything as written, double
 * quotes take a backslash before `"` or `\`, and a backslash outside quotes
 * makes the next character literal, or joins the next line on. Nothing is
 * expanded: a word says what would be.
 *
 * CommonJS, because a recorder reads commands inside Jest, which cannot
 * `require` an ES module.
 */
function* tokens(text: string, ends: RegExp): Generator<{ readonly word: Word } | { readonly end: string }> {
  let word: { -readonly [Key in keyof Word]: Word[Key] } | undefined;
  let quote: "'" | '"' | undefined;

  for (let at = 0; at < text.length; at += 1) {
    const char = text[at]!;
    const next = text[at + 1] ?? '';
    if (quote === undefined && ends.test(char)) {
      if (word !== undefined) yield { word };
      word = undefined;
      yield { end: char };
      continue;
    }
    if (quote === undefined && char === '\\' && next === '\n') {
      at += 1;
      continue;
    }
    const first = word === undefined;
    word ??= { text: '' };
    if (quote === "'") {
      if (char === "'") quote = undefined;
      else word.text += char;
    } else if (char === '\\' && next !== '' && (quote === undefined || /["\\$`]/.test(next))) {
      // In double quotes a `$` or a backtick keeps its backslash, which a pattern reads the same.
      word.text += quote !== undefined && /[$`]/.test(next) ? char + next : next;
      at += 1;
    } else if (char === quote) {
      quote = undefined;
    } else if (quote === undefined && (char === "'" || char === '"')) {
      quote = char;
    } else {
      if (char === '`' || (char === '$' && (/[\w{(@*#?$!-]/.test(next) || (quote === undefined && /['"]/.test(next))))) word.variable = true;
      if (quote === undefined && /[*?{[]/.test(char)) word.glob ??= word.text.length;
      if (quote === undefined && char === '~' && first) word.home = true;
      word.text += char;
    }
  }

  if (quote !== undefined) throw new Error(`\`${text}\` opens a ${quote} quote and never closes it`);
  if (word !== undefined) yield { word };
}

function split(text: string, ends: RegExp): readonly string[] {
  return [...tokens(text, ends)].flatMap((token) => ('word' in token ? [token.word.text] : []));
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
 * whether another command's output is piped into it, and whether a lone `&`
 * sends it to the background. A redirection is no word of its command. Throws on a bracket, a backtick or a heredoc outside
 * quotes: what stands in one is not split here.
 */
function commandsOf(line: string): readonly { readonly words: readonly Word[]; readonly piped: boolean; readonly background: boolean }[] {
  const commands: { words: Word[]; piped: boolean; background: boolean }[] = [];
  let [words, piped, redirected, heredoc]: [Word[], boolean, boolean, boolean] = [[], false, false, false];
  let before = '';

  for (const token of tokens(line, LINE_ENDS)) {
    const end = 'end' in token ? token.end : '';
    if (/[`()]/.test(end) || (heredoc && 'word' in token)) throw new Error(`\`${line}\` holds a ${heredoc ? 'heredoc' : `\`${end}\` outside quotes`}, which is not read`);
    if ('word' in token) {
      if (!redirected) words.push(token.word);
      before = redirected ? '' : token.word.text;
      redirected = false;
      continue;
    }
    if (end === '<' || end === '>') {
      // `&>` redirects both streams and sends nothing to the background.
      if (before === '&' && commands.length > 0) commands.at(-1)!.background = false;
      // `2>` names the stream it redirects.
      if (/^\d+$/.test(before)) words.pop();
      // A third `<` makes it a word given as input.
      heredoc = end === '<' && before === '<' && !heredoc;
      redirected = true;
    } else if (/[\n;&|]/.test(end) && !(end === '&' && /^[<>]$/.test(before))) {
      if (words.length > 0) {
        commands.push({ words, piped, background: end === '&' });
        piped = end === '|';
        // The second `|` of `||` takes the pipe back.
      } else if (end === '|') piped = false;
      else if (end === '&' && before === '&') commands.at(-1)!.background = false;
      words = [];
      redirected = false;
    }
    before = end;
  }

  return words.length > 0 ? [...commands, { words, piped, background: false }] : commands;
}

/** Whether `word` is one JavaScript identifier, in any script. */
function isIdentifier(word: string): boolean {
  return /^[\p{ID_Start}$_][\p{ID_Continue}$\u200C\u200D]*$/u.test(word);
}

export = { commandsOf, isIdentifier, lineWordsOf, wordsOf };
