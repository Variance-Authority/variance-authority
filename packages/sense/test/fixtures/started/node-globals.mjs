// `test` and `afterAll` as globals, which the other runners' configurations turn on.
import { after, test } from 'node:test';

globalThis.test = (name, body) => test(name, body);
globalThis.afterAll = (body) => after(body);
