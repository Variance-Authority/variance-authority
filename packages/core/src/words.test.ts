import { describe, expect, it } from 'vitest';
import words from './words.cjs';

const { commandsOf, isIdentifier, lineWordsOf, wordsOf } = words;

/**
 * A question handed to `intersection` is one argument on the command line and
 * several inside it, split the way a POSIX shell splits words, so it can be
 * pasted from where it was asked alone.
 */
describe('a question typed as one argument is split as a shell splits it', () => {
  it('splits on runs of whitespace', () => {
    expect(wordsOf('  symbol --name\tselectBalance \n')).toEqual(['symbol', '--name', 'selectBalance']);
  });

  it('keeps everything in single quotes as written, a backslash included', () => {
    expect(wordsOf("discover --declares '^(Theme|User)Context$' --text 'a\\b'")).toEqual([
      'discover',
      '--declares',
      '^(Theme|User)Context$',
      '--text',
      'a\\b',
    ]);
  });

  it('takes a backslash in double quotes as escaping a quote or a backslash, and nothing else', () => {
    expect(wordsOf('grep --query "say \\"hi\\" \\\\ \\d"')).toEqual(['grep', '--query', 'say "hi" \\ \\d']);
  });

  it('takes a backslash outside quotes as making the next character literal', () => {
    expect(wordsOf('search --query rule\\ executor')).toEqual(['search', '--query', 'rule executor']);
  });

  it('joins quoted and bare parts written without a space into one word', () => {
    expect(wordsOf(`--path ^src/'my dir'/"x"`)).toEqual(['--path', '^src/my dir/x']);
  });

  it('keeps an empty quoted word', () => {
    expect(wordsOf("grep --query ''")).toEqual(['grep', '--query', '']);
  });

  it('refuses a quote left open', () => {
    expect(() => wordsOf("discover --declares '^Theme")).toThrow("`discover --declares '^Theme` opens a ' quote and never closes it");
  });

  it('joins a line that ends in a backslash with the next', () => {
    expect(wordsOf('ask \\\n symbol --na\\\nme x')).toEqual(['ask', 'symbol', '--name', 'x']);
  });

  it('keeps an operator in a word of one command, and ends a word at it in a shell line', () => {
    expect(wordsOf(`a;b|'c;d'`)).toEqual(['a;b|c;d']);
    expect(lineWordsOf(`a;b|'c;d'`)).toEqual(['a', 'b', 'c;d']);
  });

  it('keeps the commands of a shell line apart, and says which reads another through a pipe', () => {
    expect(commandsOf(`cd a && rg 'x|y' src 2>/dev/null | head -5 || echo "$(rg z)";\nls >out 2>&1`)).toEqual([
      { words: ['cd', 'a'], piped: false },
      { words: ['rg', 'x|y', 'src'], piped: false },
      { words: ['head', '-5'], piped: true },
      { words: ['echo', '$(rg z)'], piped: false },
      { words: ['ls'], piped: false },
    ]);
    expect(commandsOf('a |\n b')).toEqual([{ words: ['a'], piped: false }, { words: ['b'], piped: true }]);
    expect(commandsOf('wc <<< text; ls')).toEqual([{ words: ['wc'], piped: false }, { words: ['ls'], piped: false }]);
  });

  it.each(['(cd a); b', 'x=$(cd a); b', 'a `b`', 'a <(b)', "a <<E\nit is\nE\nb", "a <<-'E' | b\nE"])('refuses a line whose commands it cannot all tell, as in %s', (line) => {
    expect(() => commandsOf(line)).toThrow('is not read');
  });

  it.each([['one', true], ['$one', true], ['größe', true], ['1one', false], ['a.b', false], ['', false]])('says whether %s is an identifier: %s', (word, is) => {
    expect(isIdentifier(word)).toBe(is);
  });
});
