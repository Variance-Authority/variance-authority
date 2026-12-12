import { describe, expect, it } from 'vitest';
import { LANGUAGES, membersReadOf, readsMembers } from './language.js';

describe('the members the scan reads by language', () => {
  it('reads every member of a module, the members of a Java top-level type alone, and none elsewhere', () => {
    expect(Object.fromEntries(LANGUAGES.map((id) => [id, membersReadOf(id)]))).toEqual({
      module: 'all',
      style: 'none',
      python: 'none',
      rust: 'none',
      java: 'top',
      kotlin: 'none',
      swift: 'none',
    });
  });

  it('says a language reads members when it reads any of them', () => {
    expect(LANGUAGES.filter(readsMembers)).toEqual(['module', 'java']);
  });
});
