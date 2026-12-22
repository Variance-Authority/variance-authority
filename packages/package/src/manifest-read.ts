import { parse as parseYaml } from 'yaml';

/** What `source`, the text of the manifest at `path`, holds, as an object; a `package.yaml` member is YAML. */
export function parsed(path: string, source: string): Record<string, unknown> {
  const yaml = path.endsWith('.yaml');
  try {
    const held: unknown = yaml ? parseYaml(source) : JSON.parse(source);
    return (held ?? {}) as Record<string, unknown>;
  } catch (error) {
    throw new Error(`${path} is not readable ${yaml ? 'YAML' : 'JSON'}: ${error instanceof Error ? error.message : String(error)}`);
  }
}
