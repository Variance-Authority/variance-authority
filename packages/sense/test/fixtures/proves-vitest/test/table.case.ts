import { expect, it } from 'vitest';
import { read } from '../src/table.js';

// Two of the five fields the table defines; nothing reads the other three.
it('reads the body and the status', () => {
  const made = read({ body: 'sent', status: 200, text: 'OK' });
  expect(made.data).toBe('sent');
  expect(made.status).toBe(200);
});
