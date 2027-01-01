import { describe, expect, it } from 'vitest';
import { EXIT_CLEAN, EXIT_OPERATOR } from '../exit.js';
import { checkout, commit, reach } from './reach-command.fixture.js';

describe('a file an Angular component names in its decorator', () => {
  const component = (from: string, files: string) =>
    `import { Component } from '${from}';\n@Component({ selector: 'x-card', ${files} })\nexport class Card {}\n`;
  const CARD = {
    'src/card.html': '<p>one</p>\n',
    'src/card.css': 'p { color: red }\n',
    'src/card.spec.ts': "import { Card } from './card';\nnew Card();\n",
    'src/other.html': '<p>nobody names this</p>\n',
  };

  it.each([
    { edited: 'src/card.css', files: "template: '', styleUrls: ['./card.css']" },
    { edited: 'src/card.css', files: "template: '', styleUrl: './card.css'" },
    { edited: 'src/card.html', files: "templateUrl: './card.html'" },
    { edited: 'src/card.html', files: "templateUrl: 'card.html'" },
  ])('reaches the component and its spec from $edited, named by $files', async ({ edited, files }) => {
    checkout({ ...CARD, 'src/card.ts': component('@angular/core', files) });
    commit(process.cwd(), { [edited]: 'p { color: blue }\n' }, 'edit');

    const said = await reach(['reach', '--since', 'HEAD~1']);

    expect(said.code).toBe(EXIT_CLEAN);
    expect(said.out.trim().split('\n')).toEqual([edited, 'src/card.spec.ts', 'src/card.ts']);
  });

  it('leaves a template no component names out of the walk, beside one that is named', async () => {
    checkout({ ...CARD, 'src/card.ts': component('@angular/core', "templateUrl: './card.html'") });
    commit(process.cwd(), { 'src/card.html': '<p>two</p>\n', 'src/other.html': '<p>two</p>\n' }, 'edit');

    const said = await reach(['reach', '--since', 'HEAD~1']);

    expect(said.out.trim().split('\n')).toEqual(['src/card.html', 'src/card.spec.ts', 'src/card.ts']);
    expect(said.err).toMatch(/1 left out of the walk, in no language this build reads: src\/other\.html/);
  });

  it('reaches nothing through a decorator that is not Angular\'s', async () => {
    checkout({ ...CARD, 'src/card.ts': component('./decorators', "templateUrl: './card.html'"), 'src/decorators.ts': 'export const Component = (_: object) => (it: unknown) => it;\n' });
    commit(process.cwd(), { 'src/card.html': '<p>two</p>\n' }, 'edit');

    const said = await reach(['reach', '--since', 'HEAD~1']);

    expect(said.code).toBe(EXIT_OPERATOR);
    expect(said.out).toBe('');
  });
});
