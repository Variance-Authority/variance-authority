/**
 * The config `variance init` writes: a file that explains its own settings.
 *
 * Every description, default and example is the shipped schema's, which an
 * editor shows for the same setting, so a setting is described in one place.
 * `daemon` alone is live, because it alone is on without being asked for; the
 * rest are comments, so the file changes nothing until somebody edits it. Each
 * is one line, so taking its comment marks off is the whole edit.
 *
 * A setting that makes a config render is not among them: one such setting
 * asks for all the others, so no single line of them would be valid alone.
 */

// compass: variance-authority.reach

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { repositoryRoot } from '@variance-authority/sense/cache-root';
import { CACHE_CONFIG } from '@variance-authority/sense/record-location';
import { OperatorError } from '../exit.js';
import { said } from '../here.js';

/** The settings most projects meet first, in the order the file holds them. */
const COMMENTED = ['$schema', 'suites', 'before', 'cacheRoot', 'typescript'] as const;

/** How wide a comment line may be. */
const WIDTH = 88;

interface Setting {
  readonly description: string;
  readonly default?: unknown;
  readonly examples?: readonly unknown[];
}

type Settings = Readonly<Record<'daemon' | (typeof COMMENTED)[number], Setting>>;

/** Write the config at the root of the repository `from` is in, and say so; one that is there already is refused and left as it was. */
export function initOutput(from: string): string {
  const file = join(repositoryRoot(from), CACHE_CONFIG);
  const schema = JSON.parse(readFileSync(new URL('../../schema/variance.config.schema.json', import.meta.url), 'utf8')) as { readonly properties: Settings };
  try {
    writeFileSync(file, configText(schema.properties), { flag: 'wx' });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    throw new OperatorError(`${said(file)} is there already, so \`variance init\` left it unchanged`);
  }
  return `wrote ${said(file)}: \`daemon\` is on, and each other setting is a comment that says what it does\n`;
}

function configText(settings: Settings): string {
  return [
    '// The settings of Variance Authority. To use one below, remove the `//` before its name.',
    '{',
    ...explained(settings.daemon),
    `  "daemon": ${inline(settings.daemon.default)},`,
    ...COMMENTED.flatMap((name) => ['', ...explained(settings[name]), `  // ${inline(name)}: ${inline(settings[name].default ?? settings[name].examples?.[0])},`]),
    '}',
    '',
  ].join('\n');
}

/** What a setting does as comment lines, and its default where it has a value to give: on a line of its own, so that no comment but a setting opens with a quote. */
function explained({ description, default: value }: Setting): string[] {
  const lines = [''];
  for (const word of description.split(' ')) {
    const line = lines.at(-1)!;
    if (line !== '' && line.length + word.length >= WIDTH) lines.push(word);
    else lines[lines.length - 1] = line === '' ? word : `${line} ${word}`;
  }
  if (value !== undefined) lines.push(`Default: ${inline(value)}`);
  return lines.map((line) => `  // ${line}`);
}

/** A value as JSON on one line, spaced as a person writes it. */
function inline(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(inline).join(', ')}]`;
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  return `{ ${Object.entries(value).map(([key, held]) => `${JSON.stringify(key)}: ${inline(held)}`).join(', ')} }`;
}
