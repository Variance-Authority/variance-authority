import type { Tool } from '@variance-authority/mcp/tools';
import { NO_ARGS } from '@variance-authority/mcp/tools';
import type { Help } from '@variance-authority/package/help';
import { answerGaps } from '@variance-authority/sense/names';
import { storeRowsOf } from '../snapshot.js';

/**
 * `docs_gaps` — the names other packages import and which say nothing.
 *
 * The tool an agent calls to be given work, and the reason a reading of usage is
 * worth taking: *61% of names are documented* is a statistic nobody acts on,
 * while *these eleven names are imported across a package boundary and are
 * silent* is a morning, spent on the eleven anybody would have hit first.
 *
 * A name nothing imports is left out. It may be undocumented because it is dead,
 * and a list that mixed the two would bury the ones with an audience under the
 * ones with a question mark.
 *
 * Read by the addon from the published snapshot, the one reading `variance ask
 * gaps` answers with; refused when the host holds no snapshot.
 */
export const gaps: Tool<Help> = {
  name: 'docs_gaps',
  description:
    'Published names that other packages import and that carry no documentation, most imported first, ' +
    'each with the file and line to open.',
  inputSchema: NO_ARGS,

  run(help) {
    const store = storeRowsOf(help);
    if (store === undefined) throw new Error('`docs_gaps` reads a published workspace snapshot, and this host holds none; run `variance index`');
    return answerGaps(store.rows, store.layer);
  },
};
