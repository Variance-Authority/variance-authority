import type { BuildSource } from './review-ingest-types.js';
import { BadRequest, describe, record, string } from './worker-http.js';

/** Where a pushed build says it came from. A part it leaves out stays out; a part of the wrong shape is refused. */
export function asSource(value: unknown): BuildSource {
  const source = record(value, '`source`');
  const text = (key: 'title' | 'commit' | 'run') =>
    source[key] === undefined ? {} : { [key]: string(source, key, 'source') };
  const pull = source['pull'] === undefined ? {} : { pull: asPull(source['pull']) };
  return { ...text('title'), ...text('commit'), ...pull, ...text('run') };
}

function asPull(value: unknown): NonNullable<BuildSource['pull']> {
  const pull = record(value, '`source.pull`');
  const number = pull['number'];
  if (!(Number.isSafeInteger(number) && (number as number) > 0)) {
    throw new BadRequest(`source.pull.number must be a pull request's number; received ${describe(number)}`);
  }
  return { number: number as number, address: string(pull, 'address', 'source.pull') };
}
