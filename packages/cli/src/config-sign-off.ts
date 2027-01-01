// compass: variance-authority.reach
import { fail, strings, type ParseOptions } from './config-values.js';

/** A GitHub App's login as GitHub spells it in an event. */
const BOT = /^[A-Za-z0-9_-]+\[bot\]$/;

/** The bots whose tick accepts a change, as the tick action reads them from the default branch. */
export function parseSignOff(value: unknown, options: ParseOptions): readonly string[] {
  return strings(value, 'signOff', options).map((name, index) => {
    if (!BOT.test(name)) {
      fail(`signOff[${index}]`, `must be a bot's login, such as \`acme-reviewer[bot]\`, not ${JSON.stringify(name)}; a person with write access signs off without being named`, options);
    }
    return name;
  });
}
