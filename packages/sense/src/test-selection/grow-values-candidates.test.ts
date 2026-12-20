import { describe, expect, it } from 'vitest';
import { offered } from './grow-values-candidates.js';
import type { ParameterGuard } from './grow-values.js';

describe('the candidates of a parameter compared with many literals', () => {
  const ITERATING = ['every', 'filter', 'find', 'findIndex', 'flatMap', 'forEach', 'map', 'reduce', 'some'] as const;

  /** How many times the array methods that walk an array called back while `offered` ran: its steps, whatever the clock says. */
  const steps = (shown: readonly string[], guards: readonly ParameterGuard[]): number => {
    const own = ITERATING.map((name) => [name, Array.prototype[name]] as const);
    let count = 0;
    for (const [name, method] of own) {
      Object.defineProperty(Array.prototype, name, {
        configurable: true, writable: true,
        value(this: unknown[], back: (...args: unknown[]) => unknown, ...rest: unknown[]) {
          return (method as (...args: unknown[]) => unknown).call(this, (...args: unknown[]) => (count++, back(...args)), ...rest);
        },
      });
    }
    try { offered(shown, guards); } finally { for (const [name, method] of own) Object.defineProperty(Array.prototype, name, { configurable: true, writable: true, value: method }); }
    return count;
  };
  const compared = (k: number, subject: ParameterGuard['subject']): ParameterGuard[] =>
    Array.from({ length: k }, (_, at) => ({ name: 'x', subject, test: 'compare', operator: '===', literal: String(at + 2), line: at + 2 }));

  it('takes steps linear in the literals a value is compared with', () => {
    expect(steps(['-1'], compared(4000, 'value')) / steps(['-1'], compared(500, 'value'))).toBeLessThan(12);
  });

  it('takes steps linear in the lengths a value is compared with', () => {
    expect(steps(["'a'"], compared(4000, 'length')) / steps(["'a'"], compared(500, 'length'))).toBeLessThan(12);
  });
});
