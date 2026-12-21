import type { Digest } from '@variance-authority/core/format';
import {
  APPROVALS_PATH,
  CHURN_PATH,
  CURRENT_PATH,
  FLAKINESS_PATH,
  LAST_CHANGED_PATH,
  OBSERVATIONS_PATH,
  sweepScope,
  REACH_PATH,
  VALUE_JOURNEY_PATH,
} from '@variance-authority/history';
import { RasterStoreError, rasterFrom } from '@variance-authority/raster';
import {
  HistoryWriteConflict,
  churnFrom,
  currentFrom,
  flakinessFrom,
  journeyFrom,
  lastChangedFrom,
  reachFrom,
} from '@variance-authority/server';
import type { TribunalBindings } from './bindings.js';
import { createD1Backend } from './history.js';
import { BaselineMoved, ReviewError, createReviewStore } from './review.js';
import { createBucketStore } from './store.js';
import { VERSION_PATH, serviceVersion } from './version.js';
import {
  ME_PATH,
  UNAUTHENTICATED,
  attributed,
  crossOrigin,
  introduced,
  movesBaselines,
  readable,
  requires,
  seen,
  type Policy,
  type Principal,
} from './worker-auth.js';
import {
  BadRequest,
  FoldedKey,
  Forbidden,
  MethodNotAllowed,
  asRecordBody,
  count,
  imageResponse,
  json,
  optional,
  requireMethod,
  required,
} from './worker-http.js';
import {
  asApprovals,
  asBand,
  asBuildIngest,
  asHaveRequest,
  asCurrentRequest,
  asDecisionBody,
  asIdentity,
  asKey,
  asRecordRequest,
  windowOf,
} from './worker-input.js';
import {
  ATTESTED_PATHS,
  CHANGELOG_PATH,
  DECISIONS_PATH,
  createAttestedRoutes,
  type AttestedRoute,
} from './worker-attested.js';
import { CATALOG_PATH, createCatalogRoutes, type CatalogRoute } from './worker-catalog.js';
import { createMapRoute, MAP_PATH, type MapRoute } from './worker-map.js';
import { CONCERNS_PATH, createConcernRoutes, type ConcernRoute } from './worker-concerns.js';
import { SHARE_PREFIX, createShareRoutes, type ShareRoute } from './worker-share.js';

/**
 * One `fetch` handler, four surfaces, and no outbound call.
 *
 * The operator writes the Worker entry and hands this their bindings; everything
 * below is the composition. Three of the four surfaces are protocols defined
 * elsewhere and re-served here, so a CLI configured with
 * `baselines.kind: "remote"`, a client built from
 * `@variance-authority/history/client`, and an `http` share whose endpoint is
 * `<deployment>/share` all reach this deployment unchanged.
 *
 * ## The Worker calls only who it must to know a person
 *
 * No status check, no pull-request comment, no webhook, no telemetry. The
 * pipeline reports to the server and the server reports to nobody. What goes out
 * is what recognizing a caller needs and nothing else: an issuer's public keys,
 * and GitHub during a sign-in. The token a sign-in yields is discarded, so there is
 * still nothing here to steal that is useful anywhere but here.
 *
 * ## Four capabilities, and what each one is for
 *
 * `ingest` belongs to CI and can write builds, baselines, history and the share.
 * `review` belongs to a named person and can read the review surface and decide.
 * They are separate because deciding *promotes a baseline*, and one credential
 * doing both means anything that can read a CI log can approve a regression.
 *
 * `share` reads and never decides: the share, and what review settled. `view` reads
 * what a reviewer reads and writes nothing; it exists for a deployment that opened
 * itself to anybody. Who holds which is the {@link Policy}'s to say.
 *
 * ## Recognition happens before routing
 *
 * A caller the policy does not recognize gets one sentence, whatever it asked for,
 * including for paths that do not exist. The alternative — 404 for unknown paths,
 * 401 for known ones — hands them a map of the API, and on a subject-scoped path it
 * answers "that subject exists" to somebody holding nothing. Two things answer
 * first and carry no data: the routes the policy serves itself, and {@link ME_PATH}.
 *
 * The *capability* check happens after routing, and deliberately: it can only be
 * reached by someone already recognized, so telling them what a route wants reveals
 * nothing they could not learn by trying.
 *
 * ## What is next door
 *
 * Who may do what is in [`worker-auth.ts`](./worker-auth.ts), who a request is in
 * [`policy.ts`](./policy.ts), the share in
 * [`worker-share.ts`](./worker-share.ts), the reads of what review settled in
 * [`worker-attested.ts`](./worker-attested.ts); the refusals and the readers every route
 * validates in are in [`worker-http.ts`](./worker-http.ts) and
 * [`worker-input.ts`](./worker-input.ts). What is left here is the composition and
 * the routing table, which is the part an operator has to read.
 */

export interface TribunalOptions extends TribunalBindings {
  /** Scopes every row and object. One deployment, several repositories. */
  readonly project: string;
  /** Who this deployment recognizes. There is no default: {@link declaredPolicy} reads one from what was declared. */
  readonly policy: Policy;
  /**
   * Days of builds to keep when `POST /review/sweep` is called.
   *
   * Applied by {@link Tribunal.sweep}, which the packaged Worker's cron calls, and
   * on request for a host with no schedule of its own.
   */
  readonly retentionDays?: number;
  readonly now?: () => Date;
}

/**
 * The whole service, as one `fetch` handler.
 *
 * Deliberately nothing else. A handler is what a Worker exports, what a Next
 * route handler is, and what `node:http` can be adapted to in a dozen lines — so
 * the hosts differ in their wiring and not in their router. It is
 * also the reason a `Tribunal` cannot be asked for its own secrets: a value of
 * two methods has nothing to leak when it is logged.
 */
export interface Tribunal {
  fetch(request: Request): Promise<Response>;
  /** Removes what retention says has expired. A deployment's schedule calls this, and no person has to. */
  sweep(): Promise<unknown>;
}

/**
 * The baseline-store routes, restated.
 *
 * They are `@variance-authority/remote`'s and must stay byte-identical to them —
 * a client and a server disagreeing about a URL is the class of failure that
 * presents as a verdict. They are *restated* rather than imported because that
 * package's entrypoint pulls in `node:http` to serve them, and a Worker bundle
 * that drags a Node HTTP server in to read five string constants has acquired a
 * dependency on a runtime it is not running on.
 *
 * The equality is a test, not a hope: `worker.test.ts` imports the constants from
 * `remote` and asserts these against them, so drift fails the suite rather than a
 * deployment.
 */
const BASELINE_FIND_PATH = '/baseline/find';
const BASELINE_DESCRIBE_PATH = '/baseline/describe';
const BASELINE_PUT_PATH = '/baseline/put';
const CACHE_FIND_PATH = '/cache/find';
const CACHE_PUT_PATH = '/cache/put';

/** Build the service over a database, a bucket and who it recognizes. */
export function createTribunal(options: TribunalOptions): Tribunal {
  const baselines = createBucketStore(options);
  const history = createD1Backend(options.db);
  const review = createReviewStore(options);
  const share = createShareRoutes(options);
  const attested = createAttestedRoutes(review);
  const concerns = createConcernRoutes(options);
  const catalog = createCatalogRoutes(options);
  const map = createMapRoute(options);
  const retentionDays = options.retentionDays ?? 30;
  const surfaces: Surfaces = { baselines, history, review, attested, share, concerns, catalog, map, retentionDays };

  return {
    async fetch(request: Request): Promise<Response> {
      // Inside the `try`: an issuer that cannot be reached is a failure to report,
      // and never a caller refused.
      try {
        // Here and not in a policy, so a host's own session is covered without knowing.
        const forged = crossOrigin(request);
        const served = forged ? null : await options.policy.serve?.(request);
        if (served !== null && served !== undefined) return served;

        const principal = forged ? null : await options.policy.principal(request);
        const url = new URL(request.url);
        if (url.pathname === ME_PATH) return json(200, introduced(principal, options.policy));
        if (principal === null) {
          return json(401, { error: UNAUTHENTICATED }, { 'www-authenticate': 'Bearer' });
        }
        return await route(surfaces, principal, url, request);
      } catch (error) {
        if (error instanceof BadRequest || error instanceof sweepScope.Invalid) return json(400, { error: error.message });
        if (error instanceof Forbidden) return json(403, { error: error.message });
        if (error instanceof MethodNotAllowed) return json(405, { error: error.message }, { allow: error.allow });
        if (error instanceof BaselineMoved) {
          return json(409, { error: error.message, read: error.read, current: error.current, clash: error.clash });
        }
        if (error instanceof HistoryWriteConflict) return json(409, { error: error.message });
        if (error instanceof ReviewError || error instanceof FoldedKey) return json(422, { error: error.message });
        // Reported as a failure and never as an empty answer. Every client in
        // this project turns a non-2xx into a thrown error precisely so that a
        // broken service cannot become the sentence "no baseline" or "nothing has
        // drifted".
        return json(500, { error: error instanceof Error ? error.message : String(error) });
      }
    },

    sweep: () => review.sweep(retentionDays),
  };
}

interface Surfaces {
  readonly baselines: ReturnType<typeof createBucketStore>;
  readonly history: ReturnType<typeof createD1Backend>;
  readonly review: ReturnType<typeof createReviewStore>;
  readonly attested: AttestedRoute;
  readonly share: ShareRoute;
  readonly concerns: ConcernRoute;
  readonly catalog: CatalogRoute;
  readonly map: MapRoute;
  readonly retentionDays: number;
}

async function route(
  surfaces: Surfaces,
  principal: Principal,
  url: URL,
  request: Request,
): Promise<Response> {
  const granted = principal.capability;
  const path = url.pathname;

  // --------------------------------------------------------------- version
  // First, and asked by every capability. Every other route in this file
  // assumes the caller and this deployment agree about what it serves; this is
  // the one that lets them check, and a client that has to authenticate before
  // it can ask still asks before it uploads.
  if (path === VERSION_PATH) {
    requireMethod(request, 'GET');
    return json(200, serviceVersion());
  }

  // ----------------------------------------------------------------- share
  if (path.startsWith(SHARE_PREFIX)) return surfaces.share(granted, path, request);

  // ------------------------------------------------------------- baselines
  if (path === BASELINE_FIND_PATH) {
    requires(granted, 'ingest', path);
    requireMethod(request, 'POST');
    const body = await asRecordBody(request);
    const found = await surfaces.baselines.find(asKey(body['key']), asIdentity(body['identity']));
    return json(200, { found });
  }

  if (path === BASELINE_DESCRIBE_PATH) {
    requires(granted, 'ingest', path);
    requireMethod(request, 'POST');
    const body = await asRecordBody(request);
    const described = await surfaces.baselines.describe(
      asKey(body['key']),
      asIdentity(body['identity']),
    );
    return json(200, { described });
  }

  if (path === BASELINE_PUT_PATH) {
    movesBaselines(principal, path);
    requireMethod(request, 'POST');
    const body = await asRecordBody(request);
    const raster = rasterFrom(body['raster']);
    if (raster === null) throw new BadRequest('`raster` is not a raster');
    await surfaces.baselines.put(asKey(body['key']), raster);
    return json(200, { ok: true });
  }

  if (path === CACHE_FIND_PATH) {
    requires(granted, 'ingest', path);
    requireMethod(request, 'POST');
    const body = await asRecordBody(request);
    const digest = body['digest'];
    if (typeof digest !== 'string') throw new BadRequest('`digest` must be a string');
    const raster = await surfaces.baselines.renderCache.get(
      digest as Digest,
      asIdentity(body['identity']),
    );
    return json(200, { raster });
  }

  if (path === CACHE_PUT_PATH) {
    // A run takes a hit as its own render, so a raster written here reaches a baseline.
    movesBaselines(principal, path);
    requireMethod(request, 'POST');
    const body = await asRecordBody(request);
    const raster = rasterFrom(body['raster']);
    if (raster === null) throw new BadRequest('`raster` is not a raster');
    await surfaces.baselines.renderCache.put(raster);
    return json(200, { ok: true });
  }

  // --------------------------------------------------------------- history
  const project = optional(url, 'project');

  if (path === OBSERVATIONS_PATH) {
    requires(granted, 'ingest', path);
    requireMethod(request, 'POST');
    const write = await asRecordRequest(request);
    await surfaces.history.append(write.run, write.observations, write.tokens, write.instabilities);
    // 204: the write left nothing to say, and the client treats any body on this
    // route as a shape error rather than guessing at it.
    return new Response(null, { status: 204 });
  }

  if (path === APPROVALS_PATH) {
    movesBaselines(principal, path);
    requireMethod(request, 'POST');
    await surfaces.history.appendApprovals(await asApprovals(request));
    return new Response(null, { status: 204 });
  }

  if (path === CURRENT_PATH) {
    // A read, and still a POST, and still the ingest capability. Its argument is
    // a subject list — three hundred subject ids in a query string is a 414 from
    // a proxy nobody configured — and its caller is a run deciding what to write,
    // not a person deciding what to ship (`CurrentRequest`).
    requires(granted, 'ingest', path);
    requireMethod(request, 'POST');
    return json(200, await currentFrom(surfaces.history, project, await asCurrentRequest(request)));
  }

  if (path === LAST_CHANGED_PATH) {
    readable(granted, path);
    requireMethod(request, 'GET');
    const band = optional(url, 'band');
    return json(200, {
      observation: await lastChangedFrom(
        surfaces.history,
        project,
        required(url, 'subject'),
        required(url, 'component'),
        band === undefined ? undefined : asBand(band, 'the `band` parameter'),
      ),
    });
  }

  if (path === CHURN_PATH) {
    readable(granted, path);
    requireMethod(request, 'GET');
    return json(
      200,
      await churnFrom(surfaces.history, project, required(url, 'component'), windowOf(url)),
    );
  }

  if (path === VALUE_JOURNEY_PATH) {
    readable(granted, path);
    requireMethod(request, 'GET');
    return json(
      200,
      await journeyFrom(surfaces.history, project, required(url, 'token'), windowOf(url)),
    );
  }

  if (path === REACH_PATH) {
    readable(granted, path);
    requireMethod(request, 'GET');
    return json(
      200,
      await reachFrom(surfaces.history, project, required(url, 'component'), windowOf(url)),
    );
  }

  if (path === FLAKINESS_PATH) {
    readable(granted, path);
    requireMethod(request, 'GET');
    return json(
      200,
      await flakinessFrom(surfaces.history, project, required(url, 'subject'), windowOf(url)),
    );
  }

  // ---------------------------------------------------------------- review
  if (path === CONCERNS_PATH || path.startsWith(`${CONCERNS_PATH}/`)) return surfaces.concerns(principal, url, request);
  if (path === CATALOG_PATH || path.startsWith(`${CATALOG_PATH}/`)) return surfaces.catalog(granted, url, request);
  if (path === MAP_PATH) return surfaces.map(granted, url, request);
  if (path === '/review/builds' && request.method === 'POST') {
    // The one review route the ingest token owns, and the only one it owns:
    // posting a build is what CI does, and everything else on this surface is
    // what a person does.
    requires(granted, 'ingest', path);
    await surfaces.review.ingest(await asBuildIngest(request));
    return json(201, { ok: true });
  }

  if (path === '/review/have') {
    // The ingest token's second route, and it is the same caller doing the same
    // job: a run asking which of its images this deployment can already produce,
    // so it uploads the ones it cannot. Answering names no build, reveals no
    // verdict and changes nothing — a hex digest is a question about bytes the
    // asker is holding.
    requires(granted, 'ingest', path);
    requireMethod(request, 'POST');
    return json(200, { have: await surfaces.review.have(await asHaveRequest(request)) });
  }

  if (path === '/review/builds') {
    seen(granted, path);
    requireMethod(request, 'GET');
    const limit = optional(url, 'limit');
    return json(200, { builds: await surfaces.review.builds(limit === undefined ? undefined : count(limit)) });
  }

  if (ATTESTED_PATHS.has(path)) return surfaces.attested(granted, url, request);

  if (path === '/review/sweep') {
    requires(granted, 'review', path);
    requireMethod(request, 'POST');
    const days = optional(url, 'days');
    // Reported rather than performed silently. An operator who cannot see what a
    // sweep removed cannot tell a working retention policy from one deleting a
    // build a day.
    return json(200, await surfaces.review.sweep(days === undefined ? surfaces.retentionDays : count(days)));
  }

  const build = /^\/review\/builds\/([^/]+)$/.exec(path);
  if (build?.[1] !== undefined) {
    seen(granted, path);
    requireMethod(request, 'GET');
    const detail = await surfaces.review.build(decodeURIComponent(build[1]));
    return detail === null
      ? json(404, { error: `no build "${decodeURIComponent(build[1])}" in this project` })
      : json(200, detail);
  }

  const decision = /^\/review\/builds\/([^/]+)\/subjects\/([^/]+)\/decision$/.exec(path);
  if (decision?.[1] !== undefined && decision[2] !== undefined) {
    requires(granted, 'review', path);
    requireMethod(request, 'POST');
    const body = await asRecordBody(request);
    return json(
      200,
      await surfaces.review.decide({
        build: decodeURIComponent(decision[1]),
        subject: decodeURIComponent(decision[2]),
        ...asDecisionBody(body),
        by: attributed(principal, body['by'], path),
      }),
    );
  }

  const image = /^\/review\/builds\/([^/]+)\/subjects\/([^/]+)\/(before|after|diff)\.png$/.exec(path);
  if (image?.[1] !== undefined && image[2] !== undefined && image[3] !== undefined) {
    seen(granted, path);
    requireMethod(request, 'GET');
    const bytes = await surfaces.review.image(
      decodeURIComponent(image[1]),
      decodeURIComponent(image[2]),
      image[3] as 'before' | 'after' | 'diff',
    );
    if (bytes === null) return json(404, { error: 'this build kept no such image' });
    return imageResponse(bytes);
  }

  return json(404, {
    error:
      `no route for ${request.method} ${path}. This deployment answers the baseline routes ` +
      `(${BASELINE_FIND_PATH}, ${BASELINE_DESCRIBE_PATH}, ${BASELINE_PUT_PATH}, ` +
      `${CACHE_FIND_PATH}, ${CACHE_PUT_PATH}), the history routes (${OBSERVATIONS_PATH}, ` +
      `${APPROVALS_PATH}, ${CURRENT_PATH}, ${LAST_CHANGED_PATH}, ${CHURN_PATH}, ` +
      `${FLAKINESS_PATH}, ${VALUE_JOURNEY_PATH}, ${REACH_PATH}), /review/builds, /review/have, ` +
      `${CATALOG_PATH}, ${MAP_PATH}, ${CHANGELOG_PATH}, ${DECISIONS_PATH}, ${CONCERNS_PATH} and the share under ${SHARE_PREFIX}. ` +
      `${VERSION_PATH} says which API ` +
      'version this is: a path from a different one is a client and a service that disagree ' +
      'about a recorded shape',
  });
}

/** Re-exported so an entry can recognise a store failure, and read the contract the router answers with. */
export { RasterStoreError };
export { declaredPolicy, type PolicyOptions } from './policy.js';
export type { Introduced, Policy, Principal } from './worker-auth.js';
export { TRIBUNAL_API, VERSION_PATH, serviceVersion, type ServiceVersion } from './version.js';
