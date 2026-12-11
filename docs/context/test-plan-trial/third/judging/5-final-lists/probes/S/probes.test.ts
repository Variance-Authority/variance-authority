// Small tests for the S (statelyai/xstate, @xstate/store) edits listed in lists.txt.
// Place at packages/xstate-store/test/probes.test.ts in a copy of ../xstate and run one probe with
//   node_modules/.bin/vitest run --maxWorkers=4 --project @xstate/store packages/xstate-store/test/probes.test.ts -t "^<ID> "
// S26 lives in probes-prod.test.ts (it mocks #is-development for its whole file).
// Each test must pass on the unedited source and fail with its edit in.
import { createStore } from '../src/index.ts';
import { StoreValidationError, validateSchemas } from '../src/validate.ts';
import { z } from 'zod';

function getThrown(fn: () => void): any {
  try {
    fn();
  } catch (error) {
    return error;
  }
}

function incStore() {
  return createStore({
    schemas: { events: { inc: z.object({ by: z.number() }) } },
    context: { count: 0 },
    on: { inc: (ctx, ev) => ({ count: ctx.count + ev.by }) }
  }).with(validateSchemas());
}

function invalidEmittedStore(onSend?: () => void) {
  return createStore({
    schemas: {
      events: { send: z.object({}) },
      emitted: { sent: z.object({ value: z.number() }) }
    },
    context: { count: 0 },
    on: {
      send: (_ctx, _ev, enq) => {
        onSend?.();
        enq.emit.sent({ value: 'nope' } as any);
        return { count: 1 };
      }
    }
  }).with(validateSchemas());
}

function invalidFinalContextStore() {
  return createStore({
    schemas: {
      events: { break: z.object({}) },
      context: z.object({ count: z.number() }),
      emitted: { ping: z.object({}) }
    },
    context: { count: 0 },
    on: {
      break: (_ctx, _ev, enq) => {
        enq.emit.ping();
        return { count: 'nope' } as any;
      }
    }
  }).with(validateSchemas());
}

it('KS known break: an invalid event reports reason invalidEvent', () => {
  const store = incStore();
  expect(getThrown(() => store.trigger.inc({ by: 'nope' } as any)).reason).toBe(
    'invalidEvent'
  );
});

it('S01 context: false turns off context checking', () => {
  expect(() =>
    createStore({
      schemas: { context: z.object({ count: z.number() }) },
      context: { count: 'nope' } as any,
      on: {}
    }).with(validateSchemas({ context: false }))
  ).not.toThrow();
});

it('S02 events: false turns off event checking', () => {
  const store = createStore({
    schemas: { events: { inc: z.object({ by: z.number() }) } },
    context: { count: 0 },
    on: { inc: (ctx) => ({ count: ctx.count + 1 }) }
  }).with(validateSchemas({ events: false }));
  expect(() => store.trigger.inc({ by: 'nope' } as any)).not.toThrow();
  expect(store.getSnapshot().context).toEqual({ count: 1 });
});

it('S28 context: false and events: false turn off context and event checking', () => {
  expect(() => {
    const store = createStore({
      schemas: {
        context: z.object({ count: z.number() }),
        events: { inc: z.object({ by: z.number() }) }
      },
      context: { count: 'nope' } as any,
      on: { inc: (ctx) => ctx }
    }).with(validateSchemas({ context: false, events: false }));
    store.trigger.inc({ by: 'nope' } as any);
  }).not.toThrow();
});

it('S03 emitted: false turns off emitted checking', () => {
  const spy = vi.fn();
  const store = createStore({
    schemas: {
      events: { send: z.object({}) },
      emitted: { sent: z.object({ value: z.number() }) }
    },
    context: {},
    on: {
      send: (ctx, _ev, enq) => {
        enq.emit.sent({ value: 'nope' } as any);
        return ctx;
      }
    }
  }).with(validateSchemas({ emitted: false }));
  store.on('sent', spy);
  expect(() => store.trigger.send()).not.toThrow();
  expect(spy).toHaveBeenCalledTimes(1);
});

function unknownTypesStore(options: Parameters<typeof validateSchemas>[0]) {
  return createStore({
    schemas: {
      events: { send: z.object({}) },
      emitted: { known: z.object({}) }
    },
    context: {},
    on: {
      send: (ctx, _ev, enq) => {
        (enq.emit as any).unknown();
        return ctx;
      }
    }
  }).with(validateSchemas(options));
}

it('S04 unknownEvents and unknownEmitted are set independently', () => {
  const store = unknownTypesStore({ unknownEvents: 'ignore' });
  expect(() => store.send({ type: 'unknown' } as any)).not.toThrow();
  expect(getThrown(() => store.trigger.send())?.reason).toBe('unknownEmitted');
});

it("S05 unknownEvents: 'ignore' lets an unregistered event type through", () => {
  const store = unknownTypesStore({ unknownEvents: 'ignore' });
  expect(() => store.send({ type: 'unknown' } as any)).not.toThrow();
});

it('S06 function effects are skipped by emitted checking', () => {
  const effect = vi.fn();
  const store = createStore({
    schemas: {
      events: { send: z.object({}) },
      emitted: { sent: z.object({}) }
    },
    context: {},
    on: {
      send: (ctx, _ev, enq) => {
        enq.effect(effect);
        return ctx;
      }
    }
  }).with(validateSchemas());
  expect(() => store.trigger.send()).not.toThrow();
  expect(effect).toHaveBeenCalledTimes(1);
});

it('S07 a store with event schemas but no emitted schemas can emit', () => {
  const spy = vi.fn();
  const store = createStore({
    schemas: { events: { send: z.object({}) } },
    context: {},
    on: {
      send: (ctx, _ev, enq) => {
        (enq.emit as any).anything({ a: 1 });
        return ctx;
      }
    }
  }).with(validateSchemas());
  store.on('anything' as any, spy);
  expect(() => store.trigger.send()).not.toThrow();
  expect(spy).toHaveBeenCalledWith({ type: 'anything', a: 1 });
});

function invalidInitialContextError() {
  return getThrown(() =>
    createStore({
      schemas: { context: z.object({ count: z.number() }) },
      context: { count: 'nope' } as any,
      on: {}
    }).with(validateSchemas())
  );
}

it('S08 an invalid context reports reason invalidContext', () => {
  expect(invalidInitialContextError().reason).toBe('invalidContext');
});

it('S09 an invalid context error holds the context', () => {
  expect(invalidInitialContextError().context).toEqual({ count: 'nope' });
});

it('S08i an invalid initial context reports reason invalidContext', () => {
  expect(invalidInitialContextError().reason).toBe('invalidContext');
});

it('S08t an invalid context after a transition reports reason invalidContext', () => {
  const store = invalidFinalContextStore();
  expect(getThrown(() => store.trigger.break()).reason).toBe('invalidContext');
});

it('S09i an invalid initial context error holds the context', () => {
  expect(invalidInitialContextError().context).toEqual({ count: 'nope' });
});

it('S09t an invalid context after a transition error holds the context', () => {
  const store = invalidFinalContextStore();
  expect(getThrown(() => store.trigger.break()).context).toEqual({ count: 'nope' });
});

it('S10 an invalid emitted event reports reason invalidEmitted', () => {
  const store = invalidEmittedStore();
  expect(getThrown(() => store.trigger.send()).reason).toBe('invalidEmitted');
});

it('S11 an invalid emitted event error holds the eventType', () => {
  const store = invalidEmittedStore();
  expect(getThrown(() => store.trigger.send()).eventType).toBe('sent');
});

it('S12 an invalid emitted event error holds the payload', () => {
  const store = invalidEmittedStore();
  expect(getThrown(() => store.trigger.send()).payload).toEqual({
    value: 'nope'
  });
});

it('S13 an unknownEvent error holds the payload', () => {
  const store = unknownTypesStore({});
  expect(
    getThrown(() => store.send({ type: 'unknown', a: 1 } as any)).payload
  ).toEqual({ a: 1 });
});

it('S14 an unknownEmitted error holds the payload', () => {
  const store = createStore({
    schemas: {
      events: { send: z.object({}) },
      emitted: { known: z.object({}) }
    },
    context: {},
    on: {
      send: (ctx, _ev, enq) => {
        (enq.emit as any).unknown({ a: 1 });
        return ctx;
      }
    }
  }).with(validateSchemas());
  expect(getThrown(() => store.trigger.send()).payload).toEqual({ a: 1 });
});

it('S15 validation errors carry a message', () => {
  const store = incStore();
  expect(getThrown(() => store.trigger.inc({ by: 'nope' } as any)).message).toBe(
    'Invalid event "inc"'
  );
});

it("S16 issues carries the schema's issues", () => {
  const store = incStore();
  const error = getThrown(() => store.trigger.inc({ by: 'nope' } as any));
  expect(error).toBeInstanceOf(StoreValidationError);
  expect(error.issues.length).toBeGreaterThan(0);
});

it('S17 an async context schema throws asyncValidationUnsupported', () => {
  const error = getThrown(() =>
    createStore({
      schemas: {
        context: z.object({ count: z.number() }).refine(async () => true)
      },
      context: { count: 0 },
      on: {}
    }).with(validateSchemas())
  );
  expect(error?.reason).toBe('asyncValidationUnsupported');
});

it('S18 an async emitted schema throws asyncValidationUnsupported', () => {
  const store = createStore({
    schemas: {
      events: { send: z.object({}) },
      emitted: { sent: z.object({}).refine(async () => true) }
    },
    context: {},
    on: {
      send: (ctx, _ev, enq) => {
        enq.emit.sent();
        return ctx;
      }
    }
  }).with(validateSchemas());
  expect(getThrown(() => store.trigger.send())?.reason).toBe(
    'asyncValidationUnsupported'
  );
});

it('S19 the handler never runs for an invalid event', () => {
  const handler = vi.fn((ctx: { count: number }) => ctx);
  const store = createStore({
    schemas: { events: { inc: z.object({ by: z.number() }) } },
    context: { count: 0 },
    on: { inc: handler }
  }).with(validateSchemas());
  expect(() => store.trigger.inc({ by: 'nope' } as any)).toThrow(
    StoreValidationError
  );
  expect(handler).not.toHaveBeenCalled();
});

it('S20 listeners of an invalid emitted event are not called', () => {
  const spy = vi.fn();
  const store = invalidEmittedStore();
  store.on('sent', spy);
  expect(() => store.trigger.send()).toThrow(StoreValidationError);
  expect(spy).not.toHaveBeenCalled();
});

it('S21 an invalid final context is not committed', () => {
  const store = invalidFinalContextStore();
  expect(() => store.trigger.break()).toThrow(StoreValidationError);
  expect(store.getSnapshot().context).toEqual({ count: 0 });
});

it('S22 a transition with an invalid emitted event is not committed', () => {
  const store = invalidEmittedStore();
  expect(() => store.trigger.send()).toThrow(StoreValidationError);
  expect(store.getSnapshot().context).toEqual({ count: 0 });
});

it('S23 emitted listeners do not run after an invalid final context', () => {
  const spy = vi.fn();
  const store = invalidFinalContextStore();
  store.on('ping', spy);
  expect(() => store.trigger.break()).toThrow(StoreValidationError);
  expect(spy).not.toHaveBeenCalled();
});

it('S24 can() returns false for an unknown event', () => {
  const store = createStore({
    schemas: { events: { inc: z.object({}) } },
    getInitialSnapshot: () => ({
      status: 'active' as const,
      context: {},
      output: undefined,
      error: undefined
    }),
    transition: (snapshot: any) => [snapshot, []]
  } as any).with(validateSchemas());
  expect((store.can as any).unknown()).toBe(false);
});

it('S25 can() returns false for an invalid emitted event', () => {
  const store = invalidEmittedStore();
  expect(store.can.send()).toBe(false);
});

it('S27 the extension passes on the logic it was given', () => {
  let seen: unknown;
  createStore({
    schemas: { events: { inc: z.object({}) } },
    context: {},
    on: { inc: (ctx) => ctx }
  })
    .with(validateSchemas())
    .with((logic: any) => {
      seen = logic.eventTypes;
      return logic;
    });
  expect(seen).toEqual(['inc']);
});

it('S29 the extension passes on the logic it was given, schemas included', () => {
  const schemas = { events: { inc: z.object({}) } };
  let seen: any;
  createStore({
    schemas,
    context: {},
    on: { inc: (ctx) => ctx }
  })
    .with(validateSchemas())
    .with((logic: any) => {
      seen = logic;
      return logic;
    });
  expect(seen.schemas).toBe(schemas);
  expect(seen.eventTypes).toEqual(['inc']);
});
