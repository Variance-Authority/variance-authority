/** The config `doctor` read, and each setting that acts whether or not a file sets it, with the value in force. */

// compass: variance-authority.reach

import type { rootConfig } from '@variance-authority/sense/record-location';
import { ROOT_ONLY, type ConfigFound } from '../config-load.js';
import { inline, type Setting } from '../config-schema.js';
import { said } from '../here.js';

type Settings = Readonly<Record<string, unknown>>;

/**
 * The `config` section for what `doctor` found, beside the config at the repository root and the schema's settings.
 *
 * What only the root config may set is read from there whichever file was named.
 * The other defaults act in a render, so a file that renders nothing shows only those of them it sets.
 */
export function configLines(
  { file, settings, config }: ConfigFound,
  root: ReturnType<typeof rootConfig>,
  schema: Readonly<Record<string, Setting>>,
): readonly string[] {
  return [
    `config: ${file !== undefined ? said(file) : root === undefined ? 'none' : 'none in this folder'}`,
    ...Object.entries(schema).flatMap(([name, setting]) => {
      if (name in ROOT_ONLY) return settingLines(name, setting, root?.value[name], root?.file);
      if (config === undefined && settings[name] === undefined) return [];
      // The machine a remote renderer is on chooses its own browser.
      if (name === 'browser' && config?.renderer !== undefined) return [];
      return settingLines(name, setting, settings[name], file);
    }),
  ];
}

/** A line for a setting that has a default, and for a section one for each such setting in it. */
function settingLines(name: string, setting: Setting, set: unknown, file: string | undefined): readonly string[] {
  const kind = (set as Settings | undefined)?.['kind'];
  const { properties, required } = setting.oneOf?.find((shape) => kind !== undefined && shape.properties?.['kind']?.const === kind) ?? setting;
  if (properties !== undefined) {
    // A section that cannot be written empty does nothing until it is written.
    if (set === undefined && required !== undefined) return [];
    return Object.entries(properties).flatMap(([key, within]) =>
      settingLines(`${name}.${key}`, within, (set as Settings | undefined)?.[key], file));
  }
  if (setting.default === undefined) return [];
  return [set === undefined || file === undefined
    ? `  ${name}: ${inline(setting.default)}, the default`
    : `  ${name}: ${inline(set)}, set in ${said(file)}`];
}
