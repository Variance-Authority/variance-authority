import { types } from 'node:util';

/**
 * Lets `instanceof` hold for the errors and byte arrays made outside a test's context.
 *
 * Under `vmForks` a test file runs in a context with builtins of its own, while
 * `node:fs` throws the process's `Error` and a native addon returns the
 * process's `Uint32Array`. Without this, code that asks `error instanceof Error`
 * takes the branch for a value that is no error. Only the builtin itself widens:
 * a subclass inherits this and keeps the plain check.
 */
const plain = Function.prototype[Symbol.hasInstance];
const widened: readonly [Function, (value: unknown) => boolean][] = [
  [Error, types.isNativeError],
  [Uint8Array, types.isUint8Array],
  [Uint32Array, types.isUint32Array],
];
for (const [builtin, made] of widened) {
  Object.defineProperty(builtin, Symbol.hasInstance, {
    configurable: true,
    value(this: Function, value: unknown): boolean {
      return plain.call(this, value) || (this === builtin && made(value));
    },
  });
}
