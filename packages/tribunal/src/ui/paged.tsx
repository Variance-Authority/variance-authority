/** A list read a page at a time, and the search the catalog and the notes keep in the address. */

import { useCallback, useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { Failure, Skeleton, messageOf, type Loaded } from './shell.js';

export interface Pages<Page> {
  /** Every page read so far, joined. */
  readonly read: Page | undefined;
  readonly asking: Loaded<null>;
  readonly load: (after?: Page) => Promise<void>;
  /** Asks again for the page that failed. */
  readonly retry: () => Promise<void>;
  readonly change: (to: (had: Page) => Page) => void;
}

/**
 * `ask` and `join` are stable across renders, or every render reads the first
 * page again. A new `ask` keeps the last list until it answers, and drops every
 * answer to the one before. With no `ask` nothing is read.
 */
export function usePages<Page>(
  ask: ((after?: Page) => Promise<Page>) | undefined,
  join: (had: Page, page: Page) => Page,
): Pages<Page> {
  const [read, setRead] = useState<Page>();
  const [asking, setAsking] = useState<Loaded<null>>({ state: 'loading' });

  const last = useRef<{ readonly after: Page | undefined }>(undefined);

  const load = useCallback(
    async (after?: Page): Promise<void> => {
      const mine = { after };
      last.current = mine;
      if (ask === undefined) return setAsking({ state: 'ready', value: null });
      setAsking({ state: 'loading' });
      try {
        const page = await ask(after);
        if (last.current !== mine) return;
        setRead((had) => (after === undefined || had === undefined ? page : join(had, page)));
        setAsking({ state: 'ready', value: null });
      } catch (error) {
        if (last.current !== mine) return;
        setAsking({ state: 'failed', why: messageOf(error) });
      }
    },
    [ask, join],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const change = useCallback(
    (to: (had: Page) => Page): void => setRead((had) => (had === undefined ? had : to(had))),
    [],
  );
  const retry = useCallback(() => load(last.current?.after), [load]);
  return { read, asking, load, retry, change };
}

/** Under the list: that it is loading, why it failed, or the next page. */
export function Rest<Page extends { readonly next?: unknown }>({
  pages: { read, asking, load, retry },
  label,
  more = 'Show more',
}: {
  readonly pages: Pages<Page>;
  readonly label: string;
  readonly more?: string | undefined;
}): ReactElement | null {
  if (asking.state === 'loading') return <Skeleton bars={3} label={label} />;
  if (asking.state === 'failed') return <Failure why={asking.why} retry={() => void retry()} />;
  return read?.next === undefined ? null : (
    <button type="button" onClick={() => void load(read)}>
      {more}
    </button>
  );
}

export function SearchForm({
  query,
  label,
  placeholder,
  onSearch,
  children,
}: {
  readonly query: string | undefined;
  readonly label: string;
  readonly placeholder: string;
  /** The words, trimmed and absent when there are none, and the rest of the form. */
  readonly onSearch: (query: { readonly query?: string }, form: FormData) => void;
  readonly children?: ReactNode;
}): ReactElement {
  return (
    <form
      role="search"
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const words = String(form.get('query') ?? '').trim();
        onSearch(words === '' ? {} : { query: words }, form);
      }}
    >
      <input type="search" name="query" defaultValue={query} aria-label={label} placeholder={placeholder} />
      {children}
      <button type="submit">Search</button>
    </form>
  );
}
