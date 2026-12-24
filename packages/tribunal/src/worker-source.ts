import type { BuildSource } from './review-ingest-types.js';
import { BadRequest, describe, record, string } from './worker-http.js';

/** Where a pushed build says it came from. A part it leaves out stays out; a part of the wrong shape is refused. */
export function asSource(value: unknown): BuildSource {
  const source = record(value, '`source`');
  const pull = source['pull'];
  if (pull !== undefined && !(Number.isSafeInteger(pull) && (pull as number) > 0)) {
    throw new BadRequest(`source.pull must be a pull request's number; received ${describe(pull)}`);
  }
  const text = (key: 'title' | 'repository' | 'run') =>
    source[key] === undefined ? {} : { [key]: string(source, key, 'source') };
  return { ...text('title'), ...text('repository'), ...(pull === undefined ? {} : { pull: pull as number }), ...text('run') };
}
