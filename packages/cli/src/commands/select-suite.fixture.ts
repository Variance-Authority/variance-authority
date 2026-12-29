import { fellTo } from './select-fallback.fixture.js';
import { inLeg } from './select-leg.fixture.js';
import type { Leg } from './select-leg.js';
import { skippableTests, type SelectInput } from './select-reading.fixture.js';
import { placingOf, suiteAnswer, type SuiteReading } from './select-suite.js';

/** The reading, fallen to `fell` when it widened and one is given, cut to the leg asked for, as sets. */
export function suiteOf(input: SelectInput, atDistance: Leg | undefined): SuiteReading {
  const read = skippableTests(input);
  const base = input.fell !== undefined && read.widened !== undefined ? fellTo(read, input.fell) : read;
  const reading = inLeg(base, input, atDistance);
  const edited = reading.distances !== undefined || input.ground.kind === 'before' ? input.edited : undefined;
  const whole = input.ground.kind === 'read' ? input.ground.narrowing.whole : [];
  return {
    ...suiteAnswer(reading, whole, edited),
    // The waves the shard was told it runs read one selection, and place it as one.
    ...(atDistance?.placing === undefined ? {} : { placing: placingOf(inLeg(base, input, { ...atDistance.placing, partition: true })) }),
  };
}
