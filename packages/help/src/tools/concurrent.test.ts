// compass: variance-authority.report.agent-surface
import { describe, expect, it } from 'vitest';
import { sinceIn } from './concurrent.js';

describe('the window `docs_concurrent` reads', () => {
  it('is two hours unless `since` says, and a `since` that is not text is refused', () => {
    expect(sinceIn(undefined, 10 * 3_600_000)).toBe(8 * 3_600_000);
    expect(sinceIn({ since: '3d' }, 10 * 86_400_000)).toBe(7 * 86_400_000);
    expect(() => sinceIn({ since: 2 }, 0)).toThrow('`since` is a window such as `2h`.');
  });
});
