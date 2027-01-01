import { UNATTRIBUTED } from '@variance-authority/core/attribute';
import { relationsOfFiles } from '@variance-authority/core/relate';
import { describe, expect, it } from 'vitest';
import { reachOf } from './reach-subjects.js';

/**
 * What the commit reaches, as a thing a reviewer is going to read.
 *
 * The selector's own tests next door assert the *decision* — which subjects are
 * observed and which are ruled out. These assert the *sentence*, which is a
 * different property and a stricter one: the selector may over-include for any
 * reason it likes and still be correct, while a trail printed on a build page is
 * an attribution, and an attribution that names a file nobody edited is worse
 * than no attribution at all.
 *
 * So the cases here are the ones where the answer is qualified: a subject the run
 * cannot describe, a walk that refused, and a component reached only through the
 * scan's own blind spot.
 */

const GRAPH = relationsOfFiles([
  { file: 'src/ds/tokens.css' },
  { file: 'src/ds/button.css', edges: [{ to: 'src/ds/tokens.css', kind: 'asset' }] },
  {
    file: 'src/ds/Button.tsx',
    declares: ['Button'],
    edges: [{ to: 'src/ds/button.css', kind: 'asset' }],
  },
  { file: 'src/ds/Clock.tsx', declares: ['Clock'] },
]);

const ROOTS = ['src'];

function baselines(
  entries: readonly (readonly [string, readonly string[] | undefined])[],
): ReadonlyMap<string, readonly string[] | undefined> {
  return new Map(entries);
}

describe('the chain from a changed file to a component', () => {
  it('names every hop, changed file first and component last', () => {
    const reach = reachOf({
      against: 'main',
      changed: ['src/ds/tokens.css'],
      relations: GRAPH,
      roots: ROOTS,
      baselines: baselines([['story:button', ['Button']]]),
    });

    // The whole value of the section in one assertion. `tokens.css` declares no
    // component, so nothing derived from names alone could connect it to a
    // picture; the graph connects it in two hops, and the reviewer is handed the
    // file to open rather than a component to guess about.
    expect(reach.components).toEqual([
      {
        component: 'Button',
        trail: ['src/ds/tokens.css', 'src/ds/button.css', 'src/ds/Button.tsx', 'Button'],
      },
    ]);
    expect(reach.subjects?.['story:button']?.trail?.[0]).toBe('src/ds/tokens.css');
  });

  it('separates the subject this diff reaches from the one it does not', () => {
    const reach = reachOf({
      against: 'main',
      changed: ['src/ds/tokens.css'],
      relations: GRAPH,
      roots: ROOTS,
      baselines: baselines([
        ['story:button', ['Button']],
        ['story:clock', ['Clock']],
      ]),
    });

    expect(reach.subjects?.['story:button']?.reached).toBe(true);
    expect(reach.subjects?.['story:clock']).toEqual({
      reached: false,
      through: [],
      because: 'its baseline records 1 component and this diff reaches none of them',
    });
  });

  it('says nothing at all about a subject whose baseline listed no components', () => {
    const reach = reachOf({
      against: 'main',
      changed: ['src/ds/tokens.css'],
      relations: GRAPH,
      roots: ROOTS,
      baselines: baselines([['story:new', undefined]]),
    });

    // Not `reached: false`. The run does not know what that subject is made of,
    // and `false` here would be the sentence "this commit cannot have moved it" —
    // which is exactly the claim a reviewer would use to dismiss a real change.
    expect(reach.subjects).toEqual({});
  });

  it.each([
    ['only nodes no component owns', [UNATTRIBUTED]],
    ['an empty list', []],
  ])('says nothing about a subject whose baseline recorded %s', (_, components) => {
    const reach = reachOf({
      against: 'main',
      changed: ['src/ds/tokens.css'],
      relations: GRAPH,
      roots: ROOTS,
      baselines: baselines([['page:plain', components]]),
    });

    expect(reach.subjects).toEqual({});
  });

  it('counts the components a baseline names, and not the nodes none of them owns', () => {
    const reach = reachOf({
      against: 'main',
      changed: ['src/ds/tokens.css'],
      relations: GRAPH,
      roots: ROOTS,
      baselines: baselines([['story:clock', [UNATTRIBUTED, 'Clock']]]),
    });

    expect(reach.subjects?.['story:clock']?.because).toBe(
      'its baseline records 1 component and this diff reaches none of them',
    );
  });
});

describe('a walk that could not attribute the diff', () => {
  it('leaves the subjects out entirely rather than reporting none reached', () => {
    const reach = reachOf({
      against: 'main',
      changed: ['src/ds/Missing.tsx'],
      relations: GRAPH,
      roots: ROOTS,
      baselines: baselines([['story:button', ['Button']]]),
    });

    // Absent and empty are opposite claims here: empty would say the commit was
    // understood and reaches nothing, which is what somebody merges on.
    expect(reach.subjects).toBeUndefined();
    expect(reach.whole).toContain('not in the file graph');
    expect(reach.unscanned).toEqual(['src/ds/Missing.tsx']);
  });

  it('refuses on a diff outside the graph rather than reaching nothing', () => {
    const reach = reachOf({
      against: 'main',
      changed: ['yarn.lock'],
      relations: GRAPH,
      roots: ROOTS,
      baselines: baselines([['story:button', ['Button']]]),
    });

    expect(reach.subjects).toBeUndefined();
    expect(reach.whole).toContain('none of the 1 changed file is in the file graph');
  });
});

describe('a component behind a file the scan could not read', () => {
  const UNREADABLE = relationsOfFiles([
    { file: 'src/ds/Button.tsx', declares: ['Button'] },
    {
      file: 'src/ds/legacy.js',
      unknown: 'a require() call with a specifier that is not a literal',
    },
    {
      file: 'src/ds/Clock.tsx',
      declares: ['Clock'],
      edges: [{ to: 'src/ds/legacy.js', kind: 'imports' }],
    },
  ]);

  it('is not attributed to a change it has no written edge to', () => {
    const reach = reachOf({
      against: 'main',
      changed: ['src/ds/Button.tsx'],
      relations: UNREADABLE,
      roots: ROOTS,
      baselines: baselines([['story:clock', ['Clock']]]),
    });

    // `legacy.js` may `require` `Button.tsx` by a name built at runtime. The
    // report does not guess: a recorded run sees that module load.
    expect(reach.components.map((entry) => entry.component)).toEqual(['Button']);
    expect(reach.subjects?.['story:clock']?.reached).toBe(false);
  });
});

/**
 * The chain from a package to a picture.
 *
 * The same attribution the file trails carry, one node further out. A reviewer
 * reading "your `@mui/material` bump reaches `Button`" can check it by opening
 * the file in the middle; a reviewer reading "the lockfile changed" can check
 * nothing at all, which is what this replaces.
 */
describe('the chain from a bumped package to a component', () => {
  const INSTALLED = relationsOfFiles(
    [
      {
        file: 'src/ds/Button.tsx',
        declares: ['Button'],
        packages: [{ to: '@mui/material', kind: 'imports' }],
      },
      {
        file: 'src/ds/Types.tsx',
        declares: ['Typed'],
        // Erased by every compiler, so it cannot be repainted by a bump.
        packages: [{ to: '@mui/material', kind: 'type' }],
      },
      { file: 'src/ds/Clock.tsx', declares: ['Clock'] },
    ],
    { depends: [['@mui/material', '@emotion/react']] },
  );

  it('opens the trail at the package, through the file that imports it', () => {
    const reach = reachOf({
      against: 'main',
      changed: ['yarn.lock'],
      relations: INSTALLED,
      roots: ROOTS,
      baselines: baselines([['story:button', ['Button']]]),
      install: { packages: ['@emotion/react'], manifests: ['yarn.lock', 'package.json'], moved: [] },
    });

    expect(reach.components).toEqual([
      {
        component: 'Button',
        trail: ['@emotion/react', '@mui/material', 'src/ds/Button.tsx', 'Button'],
      },
    ]);
  });

  it('does not reach a component that only imports the package as a type', () => {
    const reach = reachOf({
      against: 'main',
      changed: ['yarn.lock'],
      relations: INSTALLED,
      roots: ROOTS,
      baselines: baselines([['story:typed', ['Typed']]]),
      install: { packages: ['@mui/material'], manifests: ['yarn.lock', 'package.json'], moved: [] },
    });

    expect(reach.components.map((entry) => entry.component)).toEqual(['Button']);
    expect(reach.subjects?.['story:typed']?.reached).toBe(false);
  });

  it('says which packages nothing imports rather than refusing', () => {
    const reach = reachOf({
      against: 'main',
      changed: ['yarn.lock'],
      relations: INSTALLED,
      roots: ROOTS,
      baselines: baselines([['story:button', ['Button']]]),
      install: { packages: ['eslint'], manifests: ['yarn.lock', 'package.json'], moved: [] },
    });

    // An empty answer that is a fact, not a gap: the graph holds every file
    // that names a package, so *no file names this one* is complete.
    expect(reach.components).toEqual([]);
    expect(reach.whole).toBeUndefined();
    expect(reach.subjects?.['story:button']?.reached).toBe(false);
  });

  it('refuses when the install could not be compared, and names the reason', () => {
    const reach = reachOf({
      against: 'main',
      changed: ['yarn.lock'],
      relations: INSTALLED,
      roots: ROOTS,
      baselines: baselines([['story:button', ['Button']]]),
      install: { whole: 'yarn.lock declares __metadata.version 3, and this reader reads 4 and above' },
    });

    expect(reach.whole).toContain('__metadata.version 3');
    expect(reach.components).toEqual([]);
  });
});
