/** The way from a build to the commit, pull request and CI run it came from. */

import type { ReactElement } from 'react';
import type { BuildSummary } from '../review-types.js';
import { Out } from './shell.js';

/** The commit, the pull request and the CI run, each a link when the push said where it is. */
export function SourceLinks({ build }: { readonly build: Pick<BuildSummary, 'commit' | 'source'> }): ReactElement {
  const { repository, pull, run } = build.source ?? {};
  const under = (path: string) => (repository === undefined ? undefined : `${repository}/${path}`);
  return (
    <>
      <Out to={under(`commit/${build.commit}`)}>
        <code className="va-commit">{build.commit.slice(0, 8)}</code>
      </Out>
      {pull === undefined ? null : <Out to={under(`pull/${pull}`)}>#{pull}</Out>}
      {run === undefined ? null : <Out to={run}>CI run</Out>}
    </>
  );
}
