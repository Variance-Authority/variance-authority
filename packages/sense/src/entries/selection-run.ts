/**
 * `@variance-authority/sense/selection-run` — what a selecting run is handed by its
 * environment, and what its sessions reported.
 */

// compass: variance-authority.reach

export { changeHops, handHops, type ChangeHops } from '../test-selection/change-hops.js';
export {
  askedSelection, handedReadingFile, landingTimes, orderingTimes,
} from '../test-selection/selection-environment.js';
export {
  sessionSources, sessionsAgainst, type NamedSession, type SessionFunction, type SessionMap, type SessionRead,
  type SessionScript, type SessionSource, type SessionState, type SessionVerdict, type SessionsAgainst,
  type SessionsFile, type SessionsFunction, type SourceRead, type V8Function, type V8Range,
} from '../test-selection/session.js';
