/**
 * Everything the project has, filed where it comes from.
 *
 * Every other page starts from a build and shows what it changed. This one
 * starts from the project, so a subject nothing has touched for a month is here
 * beside the one that moved this morning: a story under its Storybook title, a
 * route under its path, anything else under its file.
 *
 * The tree is drawn from the pages read so far. The service sends them in tree
 * order, so *Show more* continues the last folder and never reopens an earlier one.
 */

import { useCallback, useEffect, useState, type ReactElement } from 'react';
import type { CatalogItem, CatalogPage as Answer } from '../catalog.js';
import type { CatalogSection } from '../catalog-place.js';
import type { ReviewClient } from './client.js';
import type { Route } from './route.js';
import { Failure, Go, Skeleton, Topbar, messageOf, type Loaded } from './shell.js';
import { when } from './text.js';

const SAID: Readonly<Record<CatalogSection, string>> = {
  story: 'Stories',
  route: 'Routes',
  file: 'Files',
  none: 'No known origin',
};

/** Mounted anew for each search, so an answer to the last one has nowhere to land. */
export function CatalogPage({
  client,
  query,
  go,
}: {
  readonly client: ReviewClient;
  readonly query?: string | undefined;
  readonly go: (route: Route) => void;
}): ReactElement {
  const [read, setRead] = useState<Answer>();
  const [asking, setAsking] = useState<Loaded<null>>({ state: 'loading' });

  const load = useCallback(
    async (after?: string): Promise<void> => {
      setAsking({ state: 'loading' });
      try {
        const page = await client.catalog({ query, after });
        setRead((had) =>
          after === undefined || had === undefined ? page : { ...page, items: [...had.items, ...page.items] },
        );
        setAsking({ state: 'ready', value: null });
      } catch (error) {
        setAsking({ state: 'failed', why: messageOf(error) });
      }
    },
    [client, query],
  );

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="va-app">
      <Topbar crumbs={[{ at: { page: 'builds' }, say: 'Builds' }]} go={go} title="Catalog" />
      <div className="va-body va-scroll">
        <div className="va-page va-catalog">
          <form
            role="search"
            onSubmit={(event) => {
              event.preventDefault();
              const words = String(new FormData(event.currentTarget).get('query') ?? '').trim();
              go({ page: 'catalog', ...(words === '' ? {} : { query: words }) });
            }}
          >
            <input
              type="search"
              name="query"
              defaultValue={query}
              aria-label="Search the catalog"
              placeholder="Name, title, address, file or component"
            />
            <button type="submit">Search</button>
          </form>

          {read === undefined ? null : <Shown page={read} query={query} client={client} go={go} />}
          {asking.state === 'loading' ? <Skeleton bars={3} label="Loading the catalog" /> : null}
          {asking.state === 'failed' ? <Failure why={asking.why} retry={() => void load(read?.next)} /> : null}
          {asking.state === 'ready' && read?.next !== undefined ? (
            <button type="button" onClick={() => void load(read.next)}>
              Show more
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function Shown({
  page,
  query,
  client,
  go,
}: {
  readonly page: Answer;
  readonly query: string | undefined;
  readonly client: ReviewClient;
  readonly go: (route: Route) => void;
}): ReactElement {
  return (
    <>
      <p className="va-note">
        {page.buildsSince === undefined ? (
          'No build is kept here, so only subjects with a baseline are listed.'
        ) : (
          <>
            The oldest build kept here ran <time dateTime={page.buildsSince}>{when(page.buildsSince)}</time>. A subject
            no kept build observed is listed only if it has a baseline.
          </>
        )}
      </p>
      {page.items.length > 0 ? null : (
        <p>{query === undefined ? 'Nothing is in the catalog yet.' : `Nothing matches “${query}”.`}</p>
      )}
      {treeOf(page.items).map((folder) => (
        <FolderView key={folder.name} folder={folder} client={client} go={go} />
      ))}
    </>
  );
}

interface Folder {
  readonly name: string;
  readonly folders: Folder[];
  readonly items: CatalogItem[];
}

/** The sections, each with its folders. Items arrive in tree order, so a folder is the last one or new. */
function treeOf(items: readonly CatalogItem[]): readonly Folder[] {
  const top: Folder = { name: '', folders: [], items: [] };
  for (const item of items) {
    let at = top;
    for (const name of [SAID[item.section], ...item.path]) {
      let next = at.folders.at(-1);
      if (next?.name !== name) {
        next = { name, folders: [], items: [] };
        at.folders.push(next);
      }
      at = next;
    }
    at.items.push(item);
  }
  return top.folders.map((section) => ({ ...section, folders: section.folders.map(joined) }));
}

/** A folder that holds one folder and nothing else is drawn with it, on one line. */
function joined(folder: Folder): Folder {
  const [only, ...others] = folder.folders;
  if (only !== undefined && others.length === 0 && folder.items.length === 0) {
    return joined({ ...only, name: `${folder.name} / ${only.name}` });
  }
  return { ...folder, folders: folder.folders.map(joined) };
}

function FolderView({
  folder,
  client,
  go,
}: {
  readonly folder: Folder;
  readonly client: ReviewClient;
  readonly go: (route: Route) => void;
}): ReactElement {
  return (
    <details open className="va-folder">
      <summary>{folder.name}</summary>
      {folder.items.length === 0 ? null : (
        <ul className="va-shelf">
          {folder.items.map((item) => (
            <ItemView key={item.subject} item={item} client={client} go={go} />
          ))}
        </ul>
      )}
      {folder.folders.map((each) => (
        <FolderView key={each.name} folder={each} client={client} go={go} />
      ))}
    </details>
  );
}

function ItemView({
  item,
  client,
  go,
}: {
  readonly item: CatalogItem;
  readonly client: ReviewClient;
  readonly go: (route: Route) => void;
}): ReactElement {
  const { subject, origin, latest, picture } = item;
  const name = origin?.name ?? subject;
  return (
    <li className="va-shelved" data-subject={subject}>
      {picture === undefined ? (
        <span className="va-shelf-picture va-note">No picture kept</span>
      ) : (
        <img className="va-shelf-picture" src={client.pictureUrl(subject, picture.id)} alt={name} loading="lazy" />
      )}
      <strong>{name}</strong>
      {name === subject ? null : <code>{subject}</code>}
      {origin?.address === undefined ? null : <Address address={origin.address} />}
      {item.section === 'story' && origin?.file !== undefined ? <code>{origin.file}</code> : null}
      {latest === undefined ? (
        <span className="va-note">Baseline only, no kept build</span>
      ) : (
        <span className="va-note">
          {latest.verdict} in{' '}
          <Go to={{ page: 'subject', build: latest.build, subject }} go={go}>
            {latest.build}
          </Go>
          {latest.branch === undefined ? null : ` on ${latest.branch}`}, {when(latest.at)}
        </span>
      )}
      {latest === undefined || picture === undefined || picture.build === latest.build ? null : (
        <span className="va-note">
          {picture.build === undefined ? 'Picture is the baseline' : `Picture from ${picture.build}`}
        </span>
      )}
    </li>
  );
}

/** A link for a page a browser opens. A run states its addresses, and `javascript:` is one too. */
function Address({ address }: { readonly address: string }): ReactElement {
  return /^https?:\/\//.test(address) ? (
    <a href={address} rel="noreferrer">
      {address}
    </a>
  ) : (
    <code>{address}</code>
  );
}
