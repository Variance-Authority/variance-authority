import { describe, expect, it } from 'vitest';
import { sourceCut } from './coverage-rows.js';
import { placeRegions } from './placed-regions.js';
import { hunksOf, placeThrough } from './placed.js';
import type { ExecutionBlock } from './reverse.js';
import { diffTexts } from './text-diff.js';

const FILE = 'src/subject.tsx';

/** The regions `recorded` is cut into, and the lines each named one has in `held`, by its name and path. */
function placedIn(recorded: string, held: string) {
  const blocks: ExecutionBlock[] = sourceCut(recorded, FILE, 'presence')!.rows.flatMap(({ kind, name, path, source, startLine, endLine }) =>
    startLine === undefined || endLine === undefined ? [] : [{ kind, name, path, source, startLine, endLine, crossings: [] }]);
  const hunks = hunksOf(diffTexts(recorded, held));
  const placed = placeRegions({ file: FILE, blocks }, { held, place: (lines) => placeThrough(hunks, lines) });
  return (name: string, path = 'entry') => {
    const region = blocks.find((block) => block.name === name && block.path === path);
    if (region === undefined) throw new Error(`no region ${name} ${path} among ${blocks.map((block) => `${block.name} ${block.path}`).join(', ')}`);
    const lines = placed.get(region)?.lines;
    return lines === undefined ? undefined : [lines.startLine, lines.endLine];
  };
}

const EFFECT = 'function C({ id, onX }) {\n  useEffect(() => {\n    load(id);\n  }, [id]);\n}\n';

describe('where a region an edit touched stands', () => {
  it('has no place when a callback of its name was written beside it, since nothing tells the two apart', () => {
    const at = placedIn(EFFECT, 'function C({ id, onX }) {\n  useEffect(() => {\n    track();\n  }, []);\n  useEffect(() => {\n    load(id, onX);\n  }, [id, onX]);\n}\n');

    expect(at('C')).toEqual([1, 8]);
    expect(at('C/useEffect.arg0')).toBeUndefined();
  });

  it('is its own callback when that is the only one of its name', () => {
    expect(placedIn(EFFECT, EFFECT.replace('load(id);\n  }, [id]', 'load(id, onX);\n  }, [id, onX]'))('C/useEffect.arg0')).toEqual([2, 4]);
  });

  it('has no place when one of two callbacks of its name was removed and the other edited', () => {
    const two = 'function C({ id }) {\n  useEffect(() => {\n    track(id);\n  }, []);\n  useEffect(() => {\n    load(id);\n  }, [id]);\n}\n';
    const one = 'function C({ id }) {\n  useEffect(() => {\n    load(id, 1);\n  }, [id, 1]);\n}\n';

    expect(placedIn(two, one)('C/useEffect.arg0')).toBeUndefined();
  });

  it('is the branch between its own first and last lines when a branch was written inside it', () => {
    const recorded = 'function f(a, b) {\n  if (a) {\n    one();\n    two();\n  }\n}\n';
    const at = placedIn(recorded, recorded.replace('    two();\n', '    if (b) {\n      two();\n    }\n'));

    expect(at('f', 'if#0/then')).toEqual([2, 7]);
  });

  it('has no place when the text holds it no more, and the lines that replaced it when the text does not parse', () => {
    const recorded = 'export function f(a) {\n  return a;\n}\n';

    expect(placedIn(recorded, recorded.replace('function f', 'function g'))('f')).toBeUndefined();
    expect(placedIn(recorded, 'export function g(a {\n  return a;\n}\n')('f')).toEqual([1, 3]);
  });
});
