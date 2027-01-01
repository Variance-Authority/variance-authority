import { describe, expect, it } from 'vitest';
import type { Use } from '@variance-authority/package/help';
import { memberName, type Members, membersStop } from './members.js';

const declared = (at: string, by = 'Props'): Use => ({ at, line: 3, by, kind: 'property', type: false });
const named = (...sites: readonly Use[]): Members => ({
  member: 'size',
  declared: sites,
  used: sites.map((site) => ({ declared: site, uses: [] })),
});

describe('a name asked for', () => {
  it.each([
    ['Tree.chainsTo', { member: 'chainsTo', on: 'Tree' }],
    ['a.b.größe', { member: 'größe', on: 'a.b' }],
    ['chainsTo', { member: 'chainsTo' }],
    ['src/tax.ts', { member: 'src/tax.ts' }],
    ['@acme/kit', { member: '@acme/kit' }],
  ])('takes a dotted name apart only when every part is an identifier: %s', (name, parts) => {
    expect(memberName(name)).toEqual(parts);
  });
});

describe('a member answer says which languages its members were not read from', () => {
  const stop = (elsewhere: readonly string[] | undefined, ...sites: readonly Use[]): string | undefined =>
    membersStop({ ...named(...sites), ...(elsewhere === undefined ? {} : { elsewhere }) });

  it('says nothing where every file is read for members, or the declarations were not read', () => {
    expect(stop([], declared('src/a.ts'))).toBeUndefined();
    expect(stop(undefined)).toBeUndefined();
  });

  it('names every language the index holds whose members were not read, in one sentence', () => {
    expect(stop(['Kotlin files', 'Swift files'])).toBe(
      "Members are read from JavaScript and TypeScript files and Java top-level and member types only, and this workspace's Kotlin files and Swift files were not read for them: " +
        "if `size` is a member there, ask their language server's workspace symbols for it, then its find-references on the declaration.",
    );
  });

  it('says the member may be declared there too, beside the declarations it lists', () => {
    expect(stop(['Rust files'], declared('src/a.ts'))).toContain("this workspace's Rust files were not read for them: if `size` is a member there too,");
  });

});
