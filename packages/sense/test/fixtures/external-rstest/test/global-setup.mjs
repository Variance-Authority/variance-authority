import { writeFileSync } from 'node:fs';
import { decide } from '../src/decide.ts';
import { setupInput } from '../src/setup-input.ts';

export default function setup() {
  writeFileSync(process.env['FIXTURE_GLOBAL_SETUP_MARK'], decide(setupInput()));
}
