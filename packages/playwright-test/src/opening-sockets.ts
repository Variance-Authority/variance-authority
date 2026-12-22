// compass: variance-authority.reach.journey
/**
 * The sockets of the contexts an attempt can reach, while they open.
 *
 * Playwright announces a socket and never says which cookies its handshake
 * took. Nor does it say when the handshake left: a page's announcement and an
 * answer about the jar reach the client apart, so one that left while the
 * journey was off is heard after it is back. A socket is believed only where
 * the journey had not come off yet, and its handshake was through when it did.
 */

import type { BrowserContext, Page, WebSocket } from '@playwright/test';

export interface OpeningSockets {
  /** Hear the sockets `context` opens, telling `lose` of one that may leave without the journey, until the function returned is called. */
  readonly hear: (context: BrowserContext, lose: () => void) => () => void;
  /** The journey comes off for the first time: what is opening, or is heard from here on, may have left without it. */
  readonly off: () => void;
}

/** `owed` says whether a socket to an address goes to a host that is owed the journey. */
export function openingSockets(owed: (address: string) => boolean): OpeningSockets {
  const opening = new Map<WebSocket, () => void>();
  let doubted = false;
  return {
    hear: (context, lose) => {
      const heard = new Set<Page>();
      const onSocket = (socket: WebSocket): void => {
        const loses = (): void => void (owed(socket.url()) && lose());
        if (doubted) return loses();
        opening.set(socket, loses);
        // Nothing says a handshake is through but a frame, or the end of the socket.
        for (const event of ['framesent', 'framereceived', 'close'] as const) {
          socket.on(event as 'close', () => void opening.delete(socket));
        }
      };
      const onPage = (page: Page): void => {
        heard.add(page);
        page.on('websocket', onSocket);
      };
      context.pages().forEach(onPage);
      context.on('page', onPage);
      return () => {
        context.off('page', onPage);
        for (const page of heard) page.off('websocket', onSocket);
      };
    },
    off: () => {
      doubted = true;
      for (const loses of opening.values()) loses();
      opening.clear();
    },
  };
}
