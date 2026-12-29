import { inLeg } from './select-leg.fixture.js';
import type { Leg } from './select-leg.js';
import { skippableTests, type SelectInput } from './select-reading.fixture.js';
import { placingOf, suiteAnswer, type SuiteReading } from './select-suite.js';

/** The reading cut to the leg asked for, as sets. */
export function suiteOf(input: SelectInput, atDistance: Leg | undefined): SuiteReading {
  const base = skippableTests(input);
  const reading = inLeg(base, input, atDistance);
  const edited = reading.distances !== undefined || input.ground.kind === 'before' ? input.edited : undefined;
  const whole = input.ground.kind === 'read' ? input.ground.narrowing.whole : [];
  return {
    ...suiteAnswer(reading, whole, edited),
    // The waves the shard was told it runs read one selection, and place it as one.
    ...(atDistance?.placing === undefined ? {} : { placing: placingOf(inLeg(base, input, { ...atDistance.placing, partition: true })) }),
  };
}
