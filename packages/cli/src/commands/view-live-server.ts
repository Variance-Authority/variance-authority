// compass: variance-authority.reach.crossings
/** Serve one indexed checkout's Map on a local address. */
import { once } from 'node:events';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { dirname, relative, sep } from 'node:path';
import { openWorkspace } from '@variance-authority/sense/checkout';
import type { DrawnMap } from '@variance-authority/report/map';
import { rootConfig } from '@variance-authority/sense/record-location';
import { parseViewLenses } from '../config-view.js';
import { OperatorError } from '../exit.js';
import { said } from '../here.js';
import type { ParsedView } from '../view-args.js';
import { readView, type ViewHere } from './view-read.js';
import { openMapWalk } from './view-map-from.js';
import { viewMap } from './view-map-read.js';

const HOST = '127.0.0.1';

function workspaceMembers(cwd: string): readonly string[] | OperatorError | undefined {
  const checkout = openWorkspace(cwd);
  if (!checkout.declares()) return undefined;
  try {
    // bound: one manifest per declared workspace member.
    const manifests = checkout.members();
    return manifests.map(({ path }) => relative(cwd, dirname(path)).split(sep).join('/') || '.');
  } catch (error) {
    return new OperatorError(`view: ${error instanceof Error ? error.message : String(error)}`);
  }
}

/** Keep the published Map and its source graph open while a browser changes the starting path. */
export async function serveLiveView(parsed: ParsedView, cwd: string, here: ViewHere = {}) {
  const config = rootConfig(cwd);
  const configured = config?.value['view'];
  const lenses = config === undefined || configured === undefined ? [] :
    parseViewLenses(configured, { source: said(config.file), baseDir: dirname(config.file) });
  const whole = viewMap(cwd);
  const scope = await openMapWalk(cwd, whole);
  const initial = parsed.from === undefined ? whole : scope(parsed.from);
  const members = workspaceMembers(cwd);
  const view = await readView(parsed, cwd, whole, here);
  let workspaceMap: DrawnMap | undefined;
  const fromWorkspace = (): DrawnMap => {
    if (members === undefined) throw new OperatorError('view: the checkout declares no workspace.');
    if (members instanceof OperatorError) throw members;
    return workspaceMap ??= scope(members);
  };

  const server = createServer((request, response) => {
    const { port } = server.address() as AddressInfo;
    const authority = `${HOST}:${port}`;
    if (request.method !== 'GET' || request.headers.host !== authority) {
      response.writeHead(404).end();
      return;
    }
    try {
      const asked = new URL(request.url ?? '/', `http://${authority}`);
      if (asked.pathname !== '/' && asked.pathname !== '/map') {
        response.writeHead(404).end();
        return;
      }
      if (asked.pathname === '/') {
        const body = view.page(initial, { lenses, workspace: members !== undefined });
        response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }).end(body);
        return;
      }
      const workspace = asked.searchParams.get('workspace') === '1';
      const from = asked.searchParams.get('from') ?? '';
      const map = workspace ? fromWorkspace() : from === '' ? whole : scope(from);
      const body = JSON.stringify(view.select(map));
      response.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(body);
    } catch (error) {
      const refused = error instanceof OperatorError;
      response.writeHead(refused ? 400 : 500, { 'content-type': 'application/json', 'cache-control': 'no-store' })
        .end(JSON.stringify({ error: refused ? error.message : 'The Map could not be read.' }));
    }
  });
  const listening = once(server, 'listening');
  server.listen(0, HOST);
  await listening;
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://${HOST}:${port}/`,
    err: view.err,
    close: () => new Promise<void>((done, fail) => server.close((error) => error === undefined ? done() : fail(error))),
  };
}
