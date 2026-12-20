import { expect, test } from 'vitest';
import { piecesOf } from '../ours/pieces-of.js';
// n subjects, each with eight keys every subject holds and two of its own.
const suite = (n) => Array.from({ length: n }, (_, at) => ({ subject: `s${at}`, keys: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', `own${at}`, `mine${at}`] }));
for (const n of [20, 40, 80, 160]) test(`n ${n}`, () => expect(piecesOf(suite(n)).size).toBe(n));
