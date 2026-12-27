// compass: variance-authority.reach.crossings
import { fail, object, type ParseOptions } from './config-values.js';

export interface ViewLens {
  readonly name: string;
  readonly path: string;
}

/** The names and starting paths offered by the live Map. */
export function parseViewLenses(value: unknown, options: ParseOptions): readonly ViewLens[] {
  const view = object(value, 'view', ['lenses'], options);
  const lenses = view['lenses'];
  if (lenses === undefined) return [];
  if (typeof lenses !== 'object' || lenses === null || Array.isArray(lenses)) {
    fail('view.lenses', 'must be an object whose names map to starting paths', options);
  }
  return Object.entries(lenses).map(([name, path]) => {
    const field = `view.lenses.${name}`;
    if (name.trim() === '' || typeof path !== 'string' || path.trim() === '') {
      fail(field, 'must have a non-empty name and starting path', options);
    }
    return { name, path };
  });
}
