/** What a build is called, and the way from it to the commit, pull request and CI run it came from. */

import type { ReactElement, ReactNode } from 'react';
import type { BuildSummary } from '../review-types.js';

type Sourced = Pick<BuildSummary, 'build' | 'commit' | 'source'>;

/** The title of the build's commit, or absent when the push did not send one. */
export function titleOf(build: Sourced): string | undefined {
  return build.source?.title;
}

/** The commit, the pull request and the CI run, each a link when the push said where it is. */
export function SourceLinks({ build }: { readonly build: Sourced }): ReactElement {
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

/** A link to a web page, or its words alone: a pushed address is somebody else's text, and `javascript:` is one too. */
function Out({ to, children }: { readonly to: string | undefined; readonly children: ReactNode }): ReactElement {
  return to !== undefined && /^https?:\/\//i.test(to) ? <a href={to}>{children}</a> : <span>{children}</span>;
}
