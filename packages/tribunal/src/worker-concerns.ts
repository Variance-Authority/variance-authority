import { CONCERN_STATES, type ConcernRegion, type ConcernState, type RaisedOn } from './concern-types.js';
import { createConcernStore, regionOf, type ConcernStore } from './concerns.js';
import type { D1Like } from './bindings.js';
import { attested, attributed, requires, type Principal } from './worker-auth.js';
import { BadRequest, MethodNotAllowed, asRecordBody, count, describe, json, optional, string } from './worker-http.js';

/**
 * The concern routes: what reviewers suspect about a render, beside whether its
 * baseline moves. The store and its reasons are in [`concerns.ts`](./concerns.ts).
 *
 * ```
 * GET  /review/concerns?build=&subject=&state=&query=&limit=&before=   → { concerns, next?, tally? }
 * POST /review/concerns/raise   → 201 { concern }
 * POST /review/concerns/<id>    → { concern }
 * ```
 *
 * ## Raised by a reviewer, read by the share token too
 *
 * Writing is a named reviewer's, as deciding is: a concern is a person saying
 * "this looks wrong", under the name they proved. Reading is also the share
 * token's, as the changelog and the decision history are
 * ([`worker-attested.ts`](./worker-attested.ts)): an agent working on the change
 * reads what a reviewer suspects without any path to raise or move a concern.
 * Ingest reads none of it, because what a concern holds is what a person wrote, and
 * an ingest credential lives where a failing job prints its environment.
 */

/** Every route in this file is this path or under it, and nothing else in the router is. */
export const CONCERNS_PATH = '/review/concerns';

/**
 * Where a reviewer raises a concern, apart from its read because Cloudflare Access
 * tells paths apart and not methods: a machine reads past Access, and everything a
 * reviewer writes sits under a path Access holds, so removing a reviewer ends it.
 */
export const RAISE_PATH = `${CONCERNS_PATH}/raise`;

export type ConcernRoute = (principal: Principal, url: URL, request: Request) => Promise<Response>;

export function createConcernRoutes(options: {
  readonly db: D1Like;
  readonly project: string;
  readonly now?: () => Date;
}): ConcernRoute {
  const concerns: ConcernStore = createConcernStore(options);

  return async (principal, url, request) => {
    const path = url.pathname;
    const granted = principal.capability;

    if (path === CONCERNS_PATH && request.method === 'GET') {
      attested(granted, path);
      const build = optional(url, 'build');
      const subject = optional(url, 'subject');
      const state = optional(url, 'state');
      const limit = optional(url, 'limit');
      const before = optional(url, 'before');
      if (limit !== undefined && count(limit) === 0) throw new BadRequest(`${path} reads at least 1 concern; received limit=0`);
      const found = await concerns.page({
        query: optional(url, 'query'),
        limit: limit === undefined ? undefined : count(limit),
        before: before === undefined ? undefined : count(before),
        ...(build !== undefined ? { seenIn: build } : {}),
        ...(subject !== undefined ? { subject } : {}),
        ...(state !== undefined ? { state: stateOf(state) } : {}),
      });
      // The tally is over what the build showed, whatever the other filters
      // narrowed the list to, so a rail can count without a second request.
      return json(200, {
        ...found,
        ...(build !== undefined ? { tally: await concerns.tally(build) } : {}),
      });
    }

    if (path === CONCERNS_PATH) {
      requires(granted, 'review', path);
      throw new MethodNotAllowed(`${path} is read with GET, and a concern is raised with POST ${RAISE_PATH}`, 'GET');
    }

    if (path === RAISE_PATH) {
      requires(granted, 'review', path);
      if (request.method !== 'POST') throw new MethodNotAllowed(`${path} is raised with POST`, 'POST');
      const body = await asRecordBody(request);
      const concern = await concerns.raise({
        ...raisedOn(body),
        subject: string(body, 'subject', 'the concern'),
        title: titleOf(body),
        by: attributed(principal, body['by'], path),
        ...words(body),
        ...placed(body['region']),
        ...(body['evidence'] !== undefined ? { evidence: evidenceOf(body['evidence']) } : {}),
        ...(body['state'] !== undefined ? { state: stateOf(body['state']) } : {}),
      });
      return json(201, { concern });
    }

    const id = /^\/review\/concerns\/(\d+)$/.exec(path)?.[1];
    if (id === undefined) return json(404, { error: `no concern route ${path}` });
    requires(granted, 'review', path);
    if (request.method !== 'POST') {
      throw new MethodNotAllowed(`${path} is moved with POST`, 'POST');
    }
    const body = await asRecordBody(request);
    const concern = await concerns.move(Number(id), {
      state: stateOf(body['state']),
      by: attributed(principal, body['by'], path),
      ...words(body),
    });
    return json(200, { concern });
  };
}

function words(body: Readonly<Record<string, unknown>>): { note?: string; hypothesis?: string } {
  const out: { note?: string; hypothesis?: string } = {};
  for (const key of ['note', 'hypothesis'] as const) {
    const value = body[key];
    if (value === undefined || value === null) continue;
    if (typeof value !== 'string') throw new BadRequest(`\`${key}\` must be a string; received ${describe(value)}`);
    if (value.trim() !== '') out[key] = value;
  }
  return out;
}

/** The picture the concern is about: a build's, by its side or its id, or any kept one, by its id. */
function raisedOn(body: Readonly<Record<string, unknown>>): RaisedOn {
  const { side } = body;
  const picture = body['picture'] === undefined ? undefined : string(body, 'picture', 'the concern');
  if (body['build'] === undefined) {
    if (picture === undefined) throw new BadRequest('the concern names the `build` it is about, or the id of a kept `picture`');
    if (side !== undefined) throw new BadRequest('`side` names a picture of a `build`, and the concern names no build');
    return { picture };
  }
  if (side !== undefined && side !== 'before' && side !== 'after') {
    throw new BadRequest(`\`side\` must be before or after; received ${describe(side)}`);
  }
  return {
    build: string(body, 'build', 'the concern'),
    ...(side === undefined ? {} : { side }),
    ...(picture === undefined ? {} : { picture }),
  };
}

function titleOf(body: Readonly<Record<string, unknown>>): string {
  const title = string(body, 'title', 'the concern');
  if (title.trim() === '') throw new BadRequest('the concern.title must say something; received only spaces');
  return title;
}

/** No region, or `null`, is the whole render; anything else is a rectangle or a 400. */
function placed(value: unknown): { region?: ConcernRegion } {
  if (value === undefined || value === null) return {};
  try {
    return { region: regionOf(value) };
  } catch (error) {
    throw new BadRequest(`\`region\` must be {x, y, width, height, component?}: ${(error as Error).message}; received ${describe(value)}`);
  }
}

function stateOf(value: unknown): ConcernState {
  if (CONCERN_STATES.includes(value as ConcernState)) return value as ConcernState;
  throw new BadRequest(`\`state\` must be one of ${CONCERN_STATES.join(', ')}; received ${describe(value)}`);
}

function evidenceOf(value: unknown): readonly string[] {
  if (!Array.isArray(value) || !value.every((item) => typeof item === 'string' && item !== '')) {
    throw new BadRequest(`\`evidence\` must be a list of non-empty strings; received ${describe(value)}`);
  }
  return value as readonly string[];
}
