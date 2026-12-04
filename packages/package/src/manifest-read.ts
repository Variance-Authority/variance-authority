import { readFileSync } from 'node:fs';
import { parse as parseYaml } from 'yaml';

/**
 * A manifest or a tsconfig, as the object it holds; a `package.yaml` member is
 * YAML. A tsconfig is JSONC whatever it is named, so a config an `extends`
 * chain reaches — Kibana's `tsconfig.base.json` — is read as `tsconfig: true`.
 */
export function read(path: string, tsconfig = path.endsWith('tsconfig.json')): Record<string, unknown> {
  return parsed(path, readFileSync(path, 'utf8'), tsconfig);
}

/** What `source`, the text of the manifest or tsconfig at `path`, holds, read as {@link read} reads it. */
export function parsed(path: string, source: string, tsconfig = path.endsWith('tsconfig.json')): Record<string, unknown> {
  const yaml = path.endsWith('.yaml');
  try {
    const held: unknown = yaml ? parseYaml(source) : JSON.parse(tsconfig ? jsonc(source) : source);
    return (held ?? {}) as Record<string, unknown>;
  } catch (error) {
    throw new Error(`${path} is not readable ${yaml ? 'YAML' : 'JSON'}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

/** Remove JSONC comments and trailing commas without touching string contents. */
function jsonc(source: string): string {
  let plain = '';
  let string = false;
  let escaped = false;
  for (let at = 0; at < source.length; at += 1) {
    const char = source[at]!;
    const next = source[at + 1];
    if (string) {
      plain += char;
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === '"') string = false;
    } else if (char === '"') {
      string = true;
      plain += char;
    } else if (char === '/' && next === '/') {
      while (at + 1 < source.length && source[at + 1] !== '\n') at += 1;
    } else if (char === '/' && next === '*') {
      at += 2;
      while (at < source.length && !(source[at] === '*' && source[at + 1] === '/')) at += 1;
      at += 1;
    } else {
      plain += char;
    }
  }

  let cleaned = '';
  string = false;
  escaped = false;
  for (let at = 0; at < plain.length; at += 1) {
    const char = plain[at]!;
    if (string) {
      cleaned += char;
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === '"') string = false;
      continue;
    }
    if (char === '"') string = true;
    if (char === ',') {
      let next = at + 1;
      while (/\s/.test(plain[next] ?? '')) next += 1;
      if (plain[next] === '}' || plain[next] === ']') continue;
    }
    cleaned += char;
  }
  return cleaned;
}
