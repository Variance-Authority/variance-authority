import { OperatorError } from './exit.js';

/**
 * A refusal that names the field.
 *
 * The field is a separate property and not only part of the message, so a caller
 * that wants to point at a line can, and so the message can never be assembled
 * without it. "Invalid configuration" sends the operator to read the whole file;
 * "`viewport.width` must be a positive integer" sends them to one line.
 */
export class ConfigError extends OperatorError {
  readonly field: string;

  constructor(source: string, field: string, said: string) {
    super(`${source}: \`${field}\` ${said}`);
    this.name = 'ConfigError';
    this.field = field;
  }
}
