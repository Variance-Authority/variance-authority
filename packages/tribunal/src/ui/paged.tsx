/** What the catalog and the notes share: a search in the address, and a list read a page at a time. */

import { useCallback, useEffect, useState, type ReactElement, type ReactNode } from 'react';
import { Failure, Skeleton, messageOf, type Loaded } from './shell.js';

export interface Pages<Page> {
  /** Every page read so far, joined. */
  readonly read: Page | undefined;
  readonly asking: Loaded<null>;
  readonly load: (after?: Page) => Promise<void>;
  readonly change: (to: (had: Page) => Page) => void;
}

/** `ask` and `join` are stable across renders, or every render reads the first page again. */
export function usePages<Page>(
  ask: (after?: Page) => Promise<Page>,
  join: (had: Page, page: Page) => Page,
): Pages<Page> {
  const [read, setRead] = useState<Page>();
  const [asking, setAsking] = useState<Loaded<null>>({ state: 'loading' });

  const load = useCallback(
    async (after?: Page): Promise<void> => {
      setAsking({ state: 'loading' });
      try {
        const page = await ask(after);
        setRead((had) => (after === undefined || had === undefined ? page : join(had, page)));
        setAsking({ state: 'ready', value: null });
      } catch (error) {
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
  return { read, asking, load, change };
}

/** Under the list: that it is loading, why it failed, or the next page. */
export function Rest<Page extends { readonly next?: unknown }>({
  pages: { read, asking, load },
  label,
}: {
  readonly pages: Pages<Page>;
  readonly label: string;
}): ReactElement | null {
  if (asking.state === 'loading') return <Skeleton bars={3} label={label} />;
  if (asking.state === 'failed') return <Failure why={asking.why} retry={() => void load(read)} />;
  return read?.next === undefined ? null : (
    <button type="button" onClick={() => void load(read)}>
      Show more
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
