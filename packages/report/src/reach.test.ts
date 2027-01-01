import { describe, expect, it } from 'vitest';
import { reachedByEdit } from './reach.js';

describe('the components an edited file leads to', () => {
  it('lists them under the file their chain starts at, and a file that leads to none not at all', () => {
    const button = { component: 'Button', trail: ['src/tokens.css', 'src/Button.tsx', 'Button'] };
    const card = { component: 'Card', trail: ['src/tokens.css', 'src/Card.tsx', 'Card'] };
    const nav = { component: 'Nav', trail: ['src/Nav.tsx', 'Nav'] };

    const files = reachedByEdit({ changed: ['src/tokens.css', 'src/Nav.tsx', 'README.md'], components: [button, nav, card] });

    expect([...files]).toEqual([
      ['src/tokens.css', [button, card]],
      ['src/Nav.tsx', [nav]],
    ]);
  });

  it('leaves out a chain that starts at an updated package, which no edited file is', () => {
    const files = reachedByEdit({
      changed: ['yarn.lock'],
      components: [{ component: 'Dialog', trail: ['@base-ui/react', 'src/Dialog.tsx', 'Dialog'] }],
    });

    expect(files.size).toBe(0);
  });
});
