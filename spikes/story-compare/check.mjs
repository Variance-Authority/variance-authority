// The comparator's own invariants, on a small planted module. Usage: node check.mjs
import assert from 'node:assert/strict';
import { carried } from './compare.mjs';
import { transform } from './transform.mjs';
const side = (source) => ({ source, functions: transform(source, 'a.ts').functions });
const a = side('function one() { return 1 }\nfunction two(x) {\n  return x.map((y) => y + 1)\n}\nconst three = () => 3\n');
const b = side('function zero() { return 0 }\nfunction one() { return 1 }\nfunction two(x) {\n  return x.map((y) => y + 2)\n}\nconst four = () => 3\n');
assert.deepEqual([...carried(a, b)], [[0, 1], [1, 2]]);
assert.deepEqual([...carried(a, a)], [[0, 0], [1, 1], [2, 2], [3, 3]]);
console.log('ok');
