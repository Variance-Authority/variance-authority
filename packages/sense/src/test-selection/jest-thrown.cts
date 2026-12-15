/**
 * What a Jest case threw first, before Jest loses its name.
 *
 * jest-circus writes a `node:assert` failure again as a message alone as the
 * case ends, and copies every error to the reporter without its prototype,
 * where `TypeError` and Jest's own assertion keep their name. The name says
 * whether a failure was a crash, so it is put on the error the reporter gets.
 */

/** A case as jest-circus hands it over, with the errors of its open attempt: each one thrown, or that and where it came from. */
interface FailedCase {
  errors: unknown[];
}

/** An event of jest-circus. One that nothing caught carries no case: it is charged to the one running. */
interface CircusEvent {
  readonly name: string;
  readonly test?: unknown;
}

const thrownIn = (held: unknown): unknown => (Array.isArray(held) ? held[0] : held);

/** `error` under its own `name`: a copy, since the object is the project's, with the prototype a handler after this one may ask for. */
function named(error: object, name: string): object {
  const { stack } = error as { stack?: unknown };
  return Object.create(Object.getPrototypeOf(error) as object | null, {
    ...Object.getOwnPropertyDescriptors(error),
    ...(stack === undefined ? {} : { stack: { value: stack, writable: true, configurable: true, enumerable: true } }),
    name: { value: name, writable: true, configurable: true, enumerable: true },
  }) as object;
}

/**
 * Keep the name of the error each case fails with first. `register` adds a
 * jest-circus handler, after the runner's own. Gives what a case that ended
 * threw first, as it was thrown; undefined for one that passed.
 */
function keepThrown(register: (handler: (event: CircusEvent, state: { readonly currentlyRunningTest?: unknown }) => void) => void): (test: FailedCase) => unknown {
  const first = new WeakMap<object, { readonly value: unknown }>();
  register((event, state) => {
    const test = (event.test ?? state.currentlyRunningTest) as FailedCase | null | undefined;
    if (test === null || test === undefined) return;
    if (event.name === 'test_start') first.delete(test);
    if (test.errors.length === 0) return;
    // Read before the case ends, where Jest rewrites it; one Jest adds as the case ends, such as a snapshot's, is read there.
    if (!first.has(test)) first.set(test, { value: thrownIn(test.errors[0]) });
    if (event.name !== 'test_done') return;
    const name = (first.get(test)?.value as { readonly name?: unknown } | null | undefined)?.name;
    const held = test.errors[0];
    const error = thrownIn(held);
    if (typeof name !== 'string' || typeof error !== 'object' || error === null) return;
    test.errors[0] = Array.isArray(held) ? [named(error, name), ...(held as unknown[]).slice(1)] : named(error, name);
  });
  return (test) => first.get(test)?.value;
}

export = { keepThrown };
