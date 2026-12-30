/// <depends path="../native/src/jsonc-cases.json" />
import { readFileSync } from 'node:fs';
import { inspect } from 'node:util';
import { describe, expect, it } from 'vitest';
import { jsoncOf } from './jsonc.js';

/** The texts the Rust reader answers for too, in `jsonc.rs`: a file one half reads and the other refuses splits a command's answer. */
const CASES = JSON.parse(readFileSync(new URL('../native/src/jsonc-cases.json', import.meta.url), 'utf8')) as readonly {
  readonly name: string; readonly text: string; readonly value?: unknown; readonly at?: string;
}[];

describe('a configuration text with comments and trailing commas', () => {
  it.each(CASES.filter((one) => one.at === undefined))('reads $name', ({ text, value }) => {
    expect(jsoncOf('at.json', text)).toEqual(value);
  });

  it.each(CASES.filter((one) => one.at !== undefined))('refuses $name by its line and column', ({ text, at }) => {
    expect(() => jsoncOf('at.json', text)).toThrow(`at.json:${at} is not valid JSON: `);
  });

  it.each([
    ['{\n  // one\n  "a" 1\n}', 'at.json:3:7 is not valid JSON: Expected \':\' after property name'],
    ['{\n  "a": yes,\n}', 'at.json:2:8 is not valid JSON: Unexpected token \'y\''],
    ['{ "token": "secret", "a": [1, 2 }', 'at.json:1:33 is not valid JSON: Expected \',\' or \']\' after array element'],
    ['{ "token": "secret", "a": x }', 'at.json:1:27 is not valid JSON: Unexpected token \'x\''],
    ['', 'at.json:1:1 is not valid JSON: Unexpected end of JSON input'],
  ])('names the column, and repeats no other text of the file: %j', (text, said) => {
    expect(() => jsoncOf('at.json', text)).toThrow(expect.objectContaining({ message: said, varianceOperatorError: true }));
  });

  it('repeats no text of the file in the cause either, which a test runner prints', () => {
    let refusal: unknown;
    try {
      jsoncOf('at.json', '{ "token": s3cret-9f }');
    } catch (error) {
      refusal = error;
    }
    expect(inspect(refusal)).toContain('at.json:1:12');
    expect(inspect(refusal)).not.toContain('s3cret');
  });
});
