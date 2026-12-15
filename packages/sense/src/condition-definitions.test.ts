import { expect, it, vi } from 'vitest';

const addon = vi.hoisted(() => ({ scanner: undefined as object | undefined, refusal: undefined as string | undefined }));
vi.mock('./addon.js', () => ({ native: () => addon.scanner, nativeRefusal: () => addon.refusal }));

const { conditionDefinitions } = await import('./condition-definitions.js');

it('explains an unavailable scanner and an older scanner without condition bindings', () => {
  addon.refusal = 'the native package is not installed';
  expect(() => conditionDefinitions('file.ts', '', 1, 1)).toThrow('the native package is not installed');
  addon.scanner = {};
  addon.refusal = undefined;
  expect(() => conditionDefinitions('file.ts', '', 1, 1)).toThrow('build the scanner again');
});
