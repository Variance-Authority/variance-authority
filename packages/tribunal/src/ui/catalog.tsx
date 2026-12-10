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

import { useCallback, useState, type ReactElement } from 'react';
import type { CatalogItem, CatalogPage as Answer } from '../catalog.js';
import type { CatalogSection } from '../catalog-place.js';
import { fromText } from '../kept-from.js';
import type { ReviewClient } from './client.js';
import { Concerns } from './concerns.js';
import { Rest, SearchForm, usePages } from './paged.js';
import { useReading } from './reading.js';
import type { Route } from './route.js';
import { Go, Topbar } from './shell.js';
import { when } from './text.js';

const SAID: Readonly<Record<CatalogSection, string>> = {
  story: 'Stories',
  route: 'Routes',
  file: 'Files',
  none: 'No known origin',
};

const joinPages = (had: Answer, page: Answer): Answer => ({ ...page, items: [...had.items, ...page.items] });

/** Mounted anew for each search, so it opens on its own loading and not on the last one's list. */
export function CatalogPage({
  client,
  reviewer,
  query,
  go,
}: {
  readonly client: ReviewClient;
  readonly reviewer: string;
  readonly query?: string | undefined;
  readonly go: (route: Route) => void;
}): ReactElement {
  const ask = useCallback((after?: Answer) => client.catalog({ query, after: after?.next }), [client, query]);
  const pages = usePages(ask, joinPages);
  const { read } = pages;

  return (
    <div className="va-app">
      <Topbar crumbs={[{ at: { page: 'builds' }, say: 'Builds' }]} go={go} title="Catalog" />
      <div className="va-body va-scroll">
        <div className="va-page va-catalog">
          <SearchForm
            query={query}
            label="Search the catalog"
            placeholder="Name, title, address, file or component"
            onSearch={(words) => go({ page: 'catalog', ...words })}
          />

          {read === undefined ? null : <Shown page={read} query={query} client={client} reviewer={reviewer} go={go} />}
          <Rest pages={pages} label="Loading the catalog" />
        </div>
      </div>
    </div>
  );
}

function Shown({
  page,
  query,
  client,
  reviewer,
  go,
}: {
  readonly page: Answer;
  readonly query: string | undefined;
  readonly client: ReviewClient;
  readonly reviewer: string;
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
        <FolderView key={folder.name} folder={folder} client={client} reviewer={reviewer} go={go} />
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
  reviewer,
  go,
}: {
  readonly folder: Folder;
  readonly client: ReviewClient;
  readonly reviewer: string;
  readonly go: (route: Route) => void;
}): ReactElement {
  return (
    <details open className="va-folder">
      <summary>{folder.name}</summary>
      {folder.items.length === 0 ? null : (
        <ul className="va-shelf">
          {folder.items.map((item) => (
            <ItemView key={item.subject} item={item} client={client} reviewer={reviewer} go={go} />
          ))}
        </ul>
      )}
      {folder.folders.map((each) => (
        <FolderView key={each.name} folder={each} client={client} reviewer={reviewer} go={go} />
      ))}
    </details>
  );
}

function whyMissing(missing: CatalogItem['missing']): string {
  switch (missing?.because) {
    case 'expired':
      return `Picture expired with build ${missing.build}.`;
    case 'elsewhere':
      return 'No picture here. This project keeps its baselines somewhere else.';
    case 'not-sent':
      return 'No picture. The run sent none.';
    default:
      return 'No picture. The reason is unknown.';
  }
}

function ItemView({
  item,
  client,
  reviewer,
  go,
}: {
  readonly item: CatalogItem;
  readonly client: ReviewClient;
  readonly reviewer: string;
  readonly go: (route: Route) => void;
}): ReactElement {
  const { subject, origin, latest, picture } = item;
  const name = origin?.name ?? subject;
  return (
    <li className="va-shelved" data-subject={subject}>
      {picture === undefined ? (
        <span className="va-shelf-picture va-note">{whyMissing(item.missing)}</span>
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
          {picture.build !== undefined
            ? `Picture from ${picture.build}`
            : picture.drewBaseline === undefined
              ? 'Picture is the baseline. The run that drew it is not kept'
              : `Picture is the baseline, drawn by ${picture.drewBaseline}`}
        </span>
      )}
      {picture === undefined ? null : (
        <Go
          to={{
            page: 'compare',
            a: { subject, picture: picture.id, ...(picture.build === undefined ? {} : { from: fromText({ side: 'after', build: picture.build }) }) },
          }}
          go={go}
        >
          Compare
        </Go>
      )}
      <Notes item={item} client={client} reviewer={reviewer} />
    </li>
  );
}

/** What people wrote about the subject, read when it is opened, and the form for the picture shown. */
function Notes({
  item: { subject, picture, notes },
  client,
  reviewer,
}: {
  readonly item: CatalogItem;
  readonly client: ReviewClient;
  readonly reviewer: string;
}): ReactElement | null {
  const viewing = useReading();
  const [opened, setOpened] = useState<{ readonly state: 'noted'; readonly seq: number }>();
  const [writing, setWriting] = useState(false);
  const [written, setWritten] = useState(0);
  const count = notes + written;
  // With no note to list, a closed form leaves nothing open.
  const expanded = opened !== undefined && (count > 0 || writing);
  const ask = (): void => setOpened({ state: 'noted', seq: 1 });
  if (count === 0 && (viewing || picture === undefined)) return null;
  return (
    <>
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => (expanded ? setOpened(undefined) : ask())}
      >
        {count === 0 ? 'Write a note' : `Notes (${count})`}
      </button>
      {opened === undefined ? null : (
        <Concerns
          client={client}
          reviewer={reviewer}
          on={picture && { picture: picture.id, ...(picture.build === undefined ? {} : { build: picture.build }) }}
          subject={{ subject, regions: [] }}
          asked={opened}
          onWriting={setWriting}
          // A concern with one step was raised just now; more steps is one that moved.
          onChanged={(concern) => concern.events.length === 1 && setWritten((had) => had + 1)}
        />
      )}
      {!expanded || writing || viewing || picture === undefined ? null : (
        <button type="button" onClick={ask}>
          Write a note
        </button>
      )}
    </>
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
