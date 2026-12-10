/**
 * Everything people wrote about the project's pictures, newest first.
 *
 * A subject's page shows what was written about that subject. This page is for
 * somebody who remembers what a note said and not where it was. A note outlasts
 * the build and the picture it was written on, so each one says what it was
 * about, and whether that is still here to open.
 */

import { useCallback, useState, type ReactElement } from 'react';
import { CONCERN_STATES, type Concern, type ConcernPage, type ConcernState } from '../concern-types.js';
import type { ReviewClient } from './client.js';
import { ConcernForm, type RaisedOn } from './concern-form.js';
import { ConcernTrail } from './concerns.js';
import { Rest, SearchForm, usePages } from './paged.js';
import { useReading } from './reading.js';
import type { Route } from './route.js';
import { Go, Topbar, messageOf } from './shell.js';

const PAGE = 50;

/** The service sends each page oldest first, and an older page goes before. */
const joinPages = ({ concerns }: ConcernPage, page: ConcernPage): ConcernPage => ({
  ...page,
  concerns: [...page.concerns, ...concerns],
});

/** Mounted anew for each search, so an answer to the last one has nowhere to land. */
export function NotesPage({
  client,
  reviewer,
  query,
  state,
  go,
}: {
  readonly client: ReviewClient;
  readonly reviewer: string;
  readonly query?: string | undefined;
  readonly state?: ConcernState | undefined;
  readonly go: (route: Route) => void;
}): ReactElement {
  const ask = useCallback(
    (after?: ConcernPage) =>
      client.concerns({ query, ...(state === undefined ? {} : { state }), limit: PAGE, before: after?.next }),
    [client, query, state],
  );
  const pages = usePages(ask, joinPages);
  const { read, change } = pages;

  /** A moved note stays where it was, though it may no longer be in the state searched for. */
  const keep = (concern: Concern): void =>
    change((had) => ({
      ...had,
      concerns: had.concerns.some((each) => each.id === concern.id)
        ? had.concerns.map((each) => (each.id === concern.id ? concern : each))
        : [...had.concerns, concern],
    }));

  return (
    <div className="va-app">
      <Topbar crumbs={[{ at: { page: 'builds' }, say: 'Builds' }]} go={go} title="Notes" />
      <div className="va-body va-scroll">
        <div className="va-page va-catalog">
          <SearchForm
            query={query}
            label="Search the notes"
            placeholder="Words in a note, its title or its subject"
            onSearch={(words, form) => {
              const asked = CONCERN_STATES.find((each) => each === form.get('state'));
              go({ page: 'notes', ...words, ...(asked === undefined ? {} : { state: asked }) });
            }}
          >
            <select name="state" defaultValue={state ?? ''} aria-label="State">
              <option value="">any state</option>
              {CONCERN_STATES.map((each) => (
                <option key={each}>{each}</option>
              ))}
            </select>
          </SearchForm>

          {read === undefined || read.concerns.length > 0 ? null : (
            <p>{query === undefined && state === undefined ? 'Nobody has written a note yet.' : 'No note matches.'}</p>
          )}
          {read === undefined ? null : (
            <ul className="va-notes">
              {[...read.concerns].reverse().map((concern) => (
                <NoteView key={concern.id} concern={concern} client={client} reviewer={reviewer} go={go} onWritten={keep} />
              ))}
            </ul>
          )}
          <Rest pages={pages} label="Loading the notes" />
        </div>
      </div>
    </div>
  );
}

/** The picture a note is on, for another one on it. Absent when it is gone. */
function pictureOf({ build, expired, picture }: Concern): RaisedOn | undefined {
  if (picture === undefined || !picture.held) return undefined;
  // A picture outlasts its build only as another build's or as a baseline, and
  // the service says so when it is not the second.
  if (build === undefined || expired === true || picture.side === 'baseline') return { picture: picture.id };
  return { build, side: picture.side };
}

function NoteView({
  concern,
  client,
  reviewer,
  go,
  onWritten,
}: {
  readonly concern: Concern;
  readonly client: ReviewClient;
  readonly reviewer: string;
  readonly go: (route: Route) => void;
  readonly onWritten: (concern: Concern) => void;
}): ReactElement {
  const viewing = useReading();
  const [writing, setWriting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string>();
  const { subject, build, picture } = concern;
  const on = pictureOf(concern);

  const write = async (action: () => Promise<Concern>): Promise<void> => {
    setBusy(true);
    setFailed(undefined);
    try {
      onWritten(await action());
      setWriting(false);
    } catch (error) {
      setFailed(messageOf(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className="va-concerns" data-note={concern.id}>
      {picture?.held === true ? (
        <img className="va-shelf-picture" src={client.pictureUrl(subject, picture.id)} alt={subject} loading="lazy" />
      ) : (
        <span className="va-shelf-picture va-note">{picture === undefined ? 'No picture recorded' : 'Picture no longer kept'}</span>
      )}
      <div className="va-card">
        {build === undefined || concern.expired === true ? (
          <code>{subject}</code>
        ) : (
          <Go to={{ page: 'subject', build, subject }} go={go}>
            {subject}
          </Go>
        )}
        <ConcernTrail
          concern={concern}
          pictureUrl={client.pictureUrl}
          busy={busy}
          onMove={(state) => void write(() => client.moveConcern(concern.id, { state, by: reviewer }))}
        />
        {failed === undefined ? null : <p className="va-failure">{failed}</p>}
        {viewing || on === undefined ? null : writing ? (
          <ConcernForm
            subject={{ subject, regions: [] }}
            on={on}
            reviewer={reviewer}
            busy={busy}
            initial="noted"
            onSave={(input) => void write(() => client.raise(input))}
            onCancel={() => setWriting(false)}
          />
        ) : (
          <p className="va-actions">
            <button type="button" onClick={() => setWriting(true)}>
              Write another on this picture
            </button>
          </p>
        )}
      </div>
    </li>
  );
}
