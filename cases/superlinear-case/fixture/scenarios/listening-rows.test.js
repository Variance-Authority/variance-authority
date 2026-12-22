import { EventEmitter } from 'node:events';
import { expect, test } from 'vitest';
import { mountRows } from '../listening-rows.js';

for (const n of [16, 32, 64, 128]) {
  test(`n ${n}`, () => {
    const bus = new EventEmitter().setMaxListeners(n);
    const rows = Array.from({ length: n }, (_, i) => i);
    const seen = [];
    mountRows(bus, rows, seen);
    bus.emit('change');
    expect(seen).toEqual(rows);
  });
}
