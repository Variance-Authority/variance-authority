// compass: variance-authority.review
import { fail, strings, type ParseOptions } from './config-values.js';

/** A GitHub App's login as GitHub spells it in an event. */
const BOT = /^[A-Za-z0-9_-]+\[bot\]$/;

/** Refuses a `signOff` that is not a list of bots. Nothing here uses the list: the tick action reads it from the default branch. */
export function checkSignOff(value: unknown, options: ParseOptions): void {
  strings(value, 'signOff', options).forEach((name, index) => {
    if (!BOT.test(name)) {
      fail(`signOff[${index}]`, `must be a bot's login, such as \`acme-reviewer[bot]\`, not ${JSON.stringify(name)}; a person with write access signs off without being named`, options);
    }
  });
}
