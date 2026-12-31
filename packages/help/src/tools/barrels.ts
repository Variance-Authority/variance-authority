import type { Tool } from '@variance-authority/mcp/tools';
import { pageOf, spellingOf, stringArg } from '@variance-authority/mcp/tools';
import type { Help } from '@variance-authority/package/help';
import { answerBarrels } from '@variance-authority/sense/names';

// compass: variance-authority.report.agent-surface

/** Barrels, and import lines of each, shown when `limit` is not said. */
const SHOWN = 20;

/**
 * `docs_barrels` — the modules that only pass other modules' names on, and what each import through one would name instead.
 *
 * It lists and changes nothing. A barrel a package entry publishes is left out, since its importers may be outside the
 * checkout, and one whose package declares side effects says so, since removing it changes what loads.
 */
export const barrels: Tool<Help> = {
  name: 'docs_barrels',
  description:
    'Barrels no package entry publishes, most imported first: each import through one, with the module ' +
    'that holds the name, however many re-exports stand between. Says which barrels declare side effects.',
  inputSchema: {
    type: 'object',
    properties: {
      from: { type: 'string', description: 'A barrel or a folder to answer for alone, relative to the root.' },
      limit: { type: 'integer', description: `Barrels, and import lines of each, the rest counted; ${SHOWN} when not said.` },
      offset: { type: 'integer', minimum: 0, description: 'Barrels to skip; 0 when not said.' },
    },
    additionalProperties: false,
  },

  run(_help, input, invocation) {
    const root = invocation?.root;
    if (root === undefined) throw new Error('`docs_barrels` reads the source index of a checkout, and this host named none');
    const { offset, limit } = pageOf(input, SHOWN, spellingOf(invocation));
    const answer = answerBarrels(root, {
      offset,
      limit,
      ...(input['from'] === undefined ? {} : { from: stringArg(input, 'from') }),
      ...(invocation?.shell === undefined ? {} : { shell: invocation.shell }),
    });
    if (answer === undefined) throw new Error('`docs_barrels` reads the source index, and no source index is published; run `variance index`');
    return answer;
  },
};
