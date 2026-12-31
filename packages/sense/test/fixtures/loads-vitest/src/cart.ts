import { join } from 'node:path';
import { Clock, freeze } from './clock';

export const NOW = freeze(1);
export const clock = new Clock();
export const NAME = join('a', 'b');

export class Cart extends Clock {
  static readonly opened = freeze(2);
  readonly total = freeze(3);
}

export const later = (): number => freeze(4);

function register(handler: () => number): () => number {
  return handler;
}

export const onSale = register(() => freeze(5));
