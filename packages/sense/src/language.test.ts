import { describe, expect, it } from 'vitest';
import { LANGUAGES, membersReadOf, readsMembers } from './language.js';

describe('the members the scan reads by language', () => {
  it('reads every member of a module and of the scripts of a component, the members of Java types but not of a local or an anonymous class, and none elsewhere', () => {
    expect(Object.fromEntries(LANGUAGES.map((id) => [id, membersReadOf(id)]))).toEqual({
      module: 'all',
      style: 'none',
      component: 'all',
      python: 'none',
      rust: 'none',
      java: 'types',
      kotlin: 'none',
      swift: 'none',
    });
  });

  it('says a language reads members when it reads any of them', () => {
    expect(LANGUAGES.filter(readsMembers)).toEqual(['module', 'component', 'java']);
  });
});
