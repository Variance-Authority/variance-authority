# Reproduction: one slow test and two loops

Vitest 5.0.1, Node 24.21.0. Record with `vitest run`, then ask `variance proves --file src/fields.test.ts --source src/fields.ts -- vitest run src/fields.test.ts`.

`src/fields.ts`

```ts
export function commas(text: string): number {
  let count = 0;
  let at = 0;
  while (at < text.length) {
    if (text.charCodeAt(at) === 44) {
      count += 1;
    }
    at += 1;
  }
  return count;
}

export function semicolons(text: string): number {
  let count = 0;
  let at = 0;
  while (at < text.length) {
    if (text.charCodeAt(at) === 59) {
      count += 1;
    }
    at += 1;
  }
  return count;
}

export function fields(text: string): number {
  return commas(text) + semicolons(text);
}
```

`src/fields.test.ts`

```ts
import { expect, test } from 'vitest';
import { fields } from './fields';

test('counts the fields of a short text', () => {
  expect(fields('a;b,c')).toBe(2);
});

test('reads a large text', () => {
  expect(() => fields('a;q=0.9,'.repeat(400000))).not.toThrow();
});
```

`vitest.config.ts`

```ts
import { defineConfig } from 'vitest/config';
import { withTestSelection } from '@variance-authority/sense/vitest';
export default withTestSelection(defineConfig({ test: { include: ['src/**/*.test.ts'] } }));
```
