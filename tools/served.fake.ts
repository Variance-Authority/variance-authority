import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

/** One request to a stand-in for GitHub's API. */
export interface Asked {
  readonly method: string | undefined;
  readonly url: URL;
  readonly text: string;
}

export type Reply = (status: number, payload?: unknown) => void;

const servers: Server[] = [];

/** Closes every server {@link served} opened in this file's checks. */
export async function closeServers(): Promise<void> {
  for (const server of servers.splice(0)) await new Promise((done) => server.close(done));
}

/** Answers JSON over local HTTP as `answer` says, and returns the address. */
export async function served(answer: (asked: Asked, reply: Reply) => void): Promise<string> {
  const server = createServer((request, response) => {
    let text = '';
    request.on('data', (chunk: Buffer) => {
      text += chunk.toString('utf8');
    });
    request.on('end', () => {
      answer({ method: request.method, url: new URL(request.url ?? '/', 'http://localhost'), text }, (status, payload) => {
        response.writeHead(status, { 'content-type': 'application/json' });
        response.end(payload === undefined ? undefined : JSON.stringify(payload));
      });
    });
  });
  servers.push(server);
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}
