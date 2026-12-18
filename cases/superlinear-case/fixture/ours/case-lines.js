// Cut from packages/sense/src/test-selection/case-lines.ts at 165d3102a: `CaseLinesBuilder.add` is O(1), but the
// call that opens a module flushes the segment of the one before it. Work deferred to the next call, linear in all.
export class CaseLinesBuilder {
  #module = -1;
  #values = [];
  #segments = [];

  add(module, value) {
    if (module !== this.#module) this.#begin(module);
    this.#values.push(value);
  }

  #begin(module) {
    if (this.#module !== -1) {
      const values = [...new Set(this.#values)].sort((left, right) => left - right);
      this.#segments.push([this.#module, values]);
    }
    this.#module = module;
    this.#values = [];
  }

  build() {
    this.#begin(-1);
    return this.#segments;
  }
}

export function valuesOverIndex(modules) {
  const builder = new CaseLinesBuilder();
  for (const [module, values] of modules.entries()) for (const value of values) builder.add(module, value);
  return builder.build();
}
