import type { Tool } from '@variance-authority/mcp/tools';
import { OFFSET_SCHEMA, pageOf, spellingOf, stringArg } from '@variance-authority/mcp/tools';
import type { Help } from '@variance-authority/package/help';
import { answerBarrels } from '@variance-authority/sense/names';

// compass: variance-authority.report.agent-surface

/** Barrels, and import lines of each, shown when `limit` is not said. */
const SHOWN = 20;

/**
 * `docs_barrels` — the modules that export only names they take from other modules, and what each import through one would name instead.
 *
 * It lists and changes nothing. A barrel a package entry publishes or another package imports is its package's
 * boundary and is left out; so is one git marks generated or a fixture package holds. One that its package's
 * `sideEffects` names says so, since removing it changes what loads.
 */
export const barrels: Tool<Help> = {
  name: 'docs_barrels',
  description:
    'Barrels internal to one package, most imported first: each import through one, with the module ' +
    'that holds the name past every re-export, and which barrels are declared to have side effects.',
  inputSchema: {
    type: 'object',
    properties: {
      from: { type: 'string', description: 'One barrel, or a folder of them.' },
      limit: { type: 'integer', description: `Barrels, and import lines of each, the rest counted; ${SHOWN} when not said.` },
      offset: OFFSET_SCHEMA,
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
