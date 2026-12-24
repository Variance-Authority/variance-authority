/** The way from a build to the commit, pull request and CI run it came from. */

import type { ReactElement } from 'react';
import type { BuildSummary } from '../review-types.js';
import { Out } from './shell.js';

/** The commit, the pull request and the CI run, each a link when the push said where it is. */
export function SourceLinks({ build }: { readonly build: Pick<BuildSummary, 'commit' | 'source'> }): ReactElement {
  const { commit, pull, run } = build.source ?? {};
  const name = <code className="va-commit">{build.commit.slice(0, 8)}</code>;
  return (
    <>
      <Out to={commit} plain={name}>
        {name}
      </Out>
      {pull === undefined ? null : <Out to={pull.address}>#{pull.number}</Out>}
      {run === undefined ? null : <Out to={run}>CI run</Out>}
    </>
  );
}
