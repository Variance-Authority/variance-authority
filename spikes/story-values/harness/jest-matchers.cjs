// Jest 30 removed `toThrowError`, an alias of `toThrow` the parents' tests use.
const answer = (run) => { try { run(); return true; } catch { return false; } };
expect.extend({
  toThrowError(received, ...expected) {
    const through = this.promise === '' ? received : () => { throw received; };
    const pass = answer(() => expect(through).toThrow(...expected));
    return { pass, message: () => `toThrowError: ${pass ? 'threw' : 'did not throw'} ${expected.join()}` };
  },
});
