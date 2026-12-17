/**
 * The project's packages as a picture, from the data the mainline's build published.
 *
 * Only data crosses from CI: the code that draws it is this bundle's, the same
 * drawing `variance view` uses, and it puts every name in as text. What a place
 * in the map shows is in the address after `#`, so a link opens on it.
 */

import { drawAddress, mapPane, type DrawnMap } from '@variance-authority/report/map';
import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react';
import type { MapAnswer } from '../worker-map.js';
import type { ReviewClient } from './client.js';
import type { Route } from './route.js';
import { Failure, Skeleton, Topbar, messageOf, type Loaded } from './shell.js';
import { when } from './text.js';

const UNRECORDED = 'the recording is not published; `variance view` in a checkout draws what the tests entered';

export function MapPage({
  client,
  line,
  go,
}: {
  readonly client: ReviewClient;
  readonly line?: string | undefined;
  readonly go: (route: Route) => void;
}): ReactElement {
  const [answer, setAnswer] = useState<Loaded<MapAnswer>>({ state: 'loading' });

  const reads = useRef(0);

  // Only the newest read may write: an earlier line's answering last would put its map under this one's address.
  const load = useCallback(async (): Promise<void> => {
    const mine = ++reads.current;
    const say = (said: Loaded<MapAnswer>): void => {
      if (reads.current === mine) setAnswer(said);
    };
    say({ state: 'loading' });
    try {
      say({ state: 'ready', value: await client.map(line) });
    } catch (error) {
      say({ state: 'failed', why: messageOf(error) });
    }
  }, [client, line]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="va-app">
      <Topbar crumbs={[{ at: { page: 'builds' }, say: 'Builds' }]} go={go} title="Map" />
      <div className="va-body va-scroll">
        <div className="va-page va-wide">
          {answer.state === 'loading' ? <Skeleton label="Loading the map" /> : null}
          {answer.state === 'failed' ? <Failure why={answer.why} retry={load} /> : null}
          {answer.state === 'ready' ? <Answered {...answer.value} /> : null}
        </div>
      </div>
    </div>
  );
}

function Answered({ line, published, newer }: MapAnswer): ReactElement {
  if (published !== undefined) {
    return (
      <>
        <p className="va-note">
          The packages of <code>{line}</code> at <code title={published.commit}>{published.commit.slice(0, 8)}</code>,
          committed {when(published.committed)}.
        </p>
        <Drawing map={published.map} />
      </>
    );
  }
  if (newer !== undefined) {
    return (
      <p>
        The map of <code>{line}</code> is published as {newer.join(' and ')}, which this deployment cannot read. Deploy
        a newer Tribunal.
      </p>
    );
  }
  return (
    <>
      <p>
        No map is published{line === undefined ? null : <> for <code>{line}</code></>}.
      </p>
      <p className="va-note">
        A build of {line === undefined ? 'the' : 'that'} mainline publishes it: run <code>variance index</code> and then{' '}
        <code>variance share --publish</code>, with the <code>share</code> in <code>variance.config.json</code> pointing
        at this deployment. The map goes with a visual run&rsquo;s report or a suite&rsquo;s execution record, so the
        build must publish one of those. For a mainline of another name, open <code>/map?line=&lt;name&gt;</code>.
      </p>
    </>
  );
}

/** What the part of the address after `#` opens, drawn again each time it changes. */
function Drawing({ map }: { readonly map: DrawnMap }): ReactElement {
  const at = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const { tab, detail } = mapPane(map, { unrecorded: UNRECORDED });
    const draw = (): void => void drawAddress({ tabs: [tab], detail }, location.hash, at.current!);
    const turn = (): void => {
      draw();
      at.current!.closest('.va-scroll')?.scrollTo({ top: 0 });
    };
    draw();
    addEventListener('hashchange', turn);
    return () => removeEventListener('hashchange', turn);
  }, [map]);

  return <div ref={at} className="va-code-map" />;
}
