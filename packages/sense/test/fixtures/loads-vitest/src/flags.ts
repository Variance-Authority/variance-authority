import { freeze } from './clock';

if (freeze(1) === 1) {
  freeze(2);
} else {
  freeze(3);
}

export const SPARE = freeze(4) || freeze(5);
