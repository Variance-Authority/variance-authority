import { appendFileSync, writeFileSync } from 'node:fs';
import { decide } from '../src/decide.js';
import { setupInput } from '../src/setup-input.js';

export default function setup(): () => void {
  const marker = process.env['FIXTURE_GLOBAL_SETUP_MARK'];
  if (marker === undefined) throw new Error('FIXTURE_GLOBAL_SETUP_MARK is required');
  writeFileSync(marker, decide(setupInput()));
  return () => appendFileSync(marker, decide('gamma'));
}
