import { withoutOrigin } from '../../format/origin.js';
import { canonicalizeColor, isColorProperty } from './color.js';

/**
 * Declaration-value canonicalization.
 *
 * Every value entering a snapshot passes through here. The job is to erase every
 * way CSS lets an author write the same thing differently — spacing, casing,
 * absolute unit choice, float formatting — so that reformatting a stylesheet is
 * not a mass-invalidation event.
 *
 * The discipline is one-directional: collapse only differences that provably
 * cannot reach a pixel. Anything that *might* render differently is left alone,
 * because an over-eager equivalence here produces a false `unchanged`, and the
 * cost of the opposite mistake is only a review that did not need to happen.
 */

/** Absolute lengths, in CSS px. Fixed by spec, so conversion is lossless. */
const ABSOLUTE_LENGTHS: Readonly<Record<string, number>> = {
  px: 1,
  pt: 96 / 72,
  pc: 16,
  in: 96,
  cm: 96 / 2.54,
  mm: 96 / 25.4,
  q: 96 / 101.6,
};

/** Angles, in degrees. */
const ANGLES: Readonly<Record<string, number>> = {
  deg: 1,
  grad: 0.9,
  rad: 180 / Math.PI,
  turn: 360,
};

/**
 * Units left symbolic because they cannot be resolved without a layout engine.
 *
 * This is the `declared-only` boundary made concrete (ADR-0002): under a profile
 * without computed style, `padding: 1rem` stays `1rem`. That is honest — it is
 * genuinely all that tier knows — and it is why JSDOM decides the token band
 * `declared-only` rather than `full`. Resolving these by assuming a root font
 * size would fabricate precision the tier does not have.
 */
export const RELATIVE_UNITS: readonly string[] = [
  'em', 'rem', 'ex', 'ch', 'cap', 'ic', 'lh', 'rlh',
  'vw', 'vh', 'vmin', 'vmax', 'vi', 'vb',
  'svw', 'svh', 'lvw', 'lvh', 'dvw', 'dvh', '%',
];

/** Decimal places kept for a length. Absorbs float noise, keeps sub-pixel intent. */
const LENGTH_PRECISION = 4;

/**
 * `origin` is the page's own, `https://shop.example` with no trailing slash. A
 * `url()` it serves is written as its path, so the port a build was served on
 * is not part of the value.
 */
export function canonicalizeValue(property: string, value: string, origin?: string): string {
  if (isColorProperty(property)) return canonicalizeColor(value);
  return canonicalizeTokens(value, origin);
}

/**
 * Rewrite a value token by token.
 *
 * Quoted strings and `url()` payloads are passed through untouched: a font
 * family name and a resource path are opaque data, and normalizing their case
 * would change what they refer to.
 */
export function canonicalizeTokens(value: string, origin?: string): string {
  const out: string[] = [];
  let index = 0;
  const input = value.trim();

  while (index < input.length) {
    const char = input[index]!;

    if (/\s/.test(char)) {
      if (out.length > 0 && out[out.length - 1] !== ' ') out.push(' ');
      index += 1;
      continue;
    }

    if (char === '"' || char === "'") {
      const end = closingQuote(input, index);
      out.push(input.slice(index, end + 1));
      index = end + 1;
      continue;
    }

    if (input.slice(index).toLowerCase().startsWith('url(')) {
      const end = matchingParen(input, index + 3);
      out.push(sameOriginPath(`url${input.slice(index + 3, end + 1)}`, origin));
      index = end + 1;
      continue;
    }

    // A hex colour is one token: its digits are not a magnitude, so a leading
    // zero or an `e` among them is part of which colour it is.
    const hash = /^#[\w-]+/.exec(input.slice(index));
    if (hash) {
      out.push(hash[0].toLowerCase());
      index += hash[0].length;
      continue;
    }

    const numeric = /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?([a-z%]*)/i.exec(input.slice(index));
    if (numeric && numeric[0].length > 0) {
      out.push(canonicalizeDimension(numeric[0]));
      index += numeric[0].length;
      continue;
    }

    const identifier = /^[a-z_-][\w-]*/i.exec(input.slice(index));
    if (identifier) {
      // Unquoted identifiers are CSS keywords and function names, both
      // case-insensitive to the parser and therefore safe to fold.
      out.push(identifier[0].toLowerCase());
      index += identifier[0].length;
      continue;
    }

    // Punctuation: `,` `(` `)` `/` `*`. Drop whitespace before a comma so
    // `a , b` and `a, b` converge.
    if (char === ',' && out[out.length - 1] === ' ') out.pop();
    out.push(char);
    index += 1;
  }

  return out.join('').trim();
}

/** One `url(…)` token, with the page's own origin dropped from its payload. */
function sameOriginPath(token: string, origin: string | undefined): string {
  if (origin === undefined) return token;
  const match = /^url\(\s*(["']?)(.*?)\1\s*\)$/s.exec(token);
  const url = match?.[2];
  if (url === undefined) return token;
  const path = withoutOrigin(url, origin);
  return path === url ? token : `url(${match![1]}${path}${match![1]})`;
}

/** Canonicalize one `<number><unit>` token. */
export function canonicalizeDimension(token: string): string {
  const match = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)([a-z%]*)$/i.exec(token);
  if (!match) return token.toLowerCase();

  const magnitude = Number.parseFloat(match[1]!);
  const unit = match[2]!.toLowerCase();

  if (!Number.isFinite(magnitude)) return token.toLowerCase();

  // A zero length is unitless per spec, and `0`, `0px`, `0em` are the same
  // declaration written three ways.
  if (magnitude === 0 && (unit === '' || unit in ABSOLUTE_LENGTHS || isRelativeUnit(unit))) {
    return '0';
  }

  const lengthFactor = ABSOLUTE_LENGTHS[unit];
  if (lengthFactor !== undefined) return `${round(magnitude * lengthFactor)}px`;

  const angleFactor = ANGLES[unit];
  if (angleFactor !== undefined) return `${round(magnitude * angleFactor)}deg`;

  return `${round(magnitude)}${unit}`;
}

export function isRelativeUnit(unit: string): boolean {
  return RELATIVE_UNITS.includes(unit.toLowerCase());
}

function round(value: number): number {
  const factor = 10 ** LENGTH_PRECISION;
  const rounded = Math.round(value * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function closingQuote(input: string, start: number): number {
  const quote = input[start];
  for (let i = start + 1; i < input.length; i += 1) {
    if (input[i] === '\\') {
      i += 1;
      continue;
    }
    if (input[i] === quote) return i;
  }
  return input.length - 1;
}

/**
 * The index of the `)` that closes the `(` at `openIndex`, or `input.length`
 * when nothing closes it. A parenthesis inside a quoted string is text, and a
 * backslash escapes the character after it inside one.
 */
export function matchingParen(input: string, openIndex: number): number {
  let depth = 0;
  let quote: string | undefined;

  for (let i = openIndex; i < input.length; i += 1) {
    const char = input[i];
    if (quote !== undefined) {
      if (char === '\\') i += 1;
      else if (char === quote) quote = undefined;
    } else if (char === '"' || char === "'") {
      quote = char;
    } else if (char === '(') {
      depth += 1;
    } else if (char === ')') {
      depth -= 1;
      if (depth === 0) return i;
    }
  }

  return input.length;
}
