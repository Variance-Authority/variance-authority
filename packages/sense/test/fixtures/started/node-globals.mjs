// `test` as a global, which the other runners' configurations turn on.
import { test } from 'node:test';

globalThis.test = (name, body) => test(name, body);
