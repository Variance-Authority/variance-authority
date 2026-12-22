/**
 * `docs_test_composition` — what one test is made of, read off the recording:
 * the smaller tests whose journeys sit inside its own, the larger ones holding
 * it, and the regions none of its pieces entered. Asked of a file of several
 * tests, or of a folder, with no name: its tests grouped by the code they ran.
 *
 * Nothing runs at question time and no source is read; the recording owns what
 * each test entered, and the answer is a set of counts and places over it.
 */

// compass: variance-authority.report.agent-surface

import { testCompositions, testGroups, type TestGroups } from '@variance-authority/sense/journeys';
import { spellingOf, type Tool } from '@variance-authority/mcp/tools';
import { ASKED_TEST_INPUT, askedTest, suitesAnswer, type SuiteAnswer } from './asked-test.js';
import { RECORDING } from './format.js';
import { formatTestComposition } from './test-composition-format.js';
import { formatTestGroups } from './test-groups-format.js';

/** Typed over nothing, like `docs_journey_map`: the checkout is the one the host names on the call. */
export const testCompositionTool: Tool<unknown> = {
  name: 'docs_test_composition',
  description:
    'What one recorded test is made of: the smaller tests whose code sits inside its own (its ' +
    'pieces), the larger tests holding it (its wholes), and the code no piece ran, which a test ' +
    'nearer that code would cover more cheaply. A test file of several tests with no name, or a folder: ' +
    'its tests grouped by the code they ran, and where each group parts from the rest. Use docs_test_claims to hold a test against its name ' +
    `and steps. ${RECORDING}; reads no source.`,
  inputSchema: {
    ...ASKED_TEST_INPUT,
    properties: {
      file: { type: 'string', description: 'The test file, or a folder of them, from the root of the checkout or of the file system.' },
      name: { type: 'string', description: 'The test\'s name or a word of it; without it, a file of several tests is grouped.' },
    },
  },

  run: (_subject, input, invocation) => {
    const { root, file, name } = askedTest('test-composition', input, invocation);
    const composed = (): SuiteAnswer[] => testCompositions(root, file, name).map(({ suite, composition }) => ({
      ...(suite === undefined ? {} : { suite }),
      ...(composition.notRecorded === undefined || composition.notRecorded === null
        ? { answer: formatTestComposition(composition) }
        : { refused: composition.notRecorded }),
    }));
    if (name !== undefined) return suitesAnswer(root, composed());
    const grouped = testGroups(root, file);
    // A file's one test is read as that test, in each suite that holds just the one.
    const alone = grouped.some(({ groups }) => isOneTest(groups)) ? composed() : [];
    return suitesAnswer(root, grouped.map(({ suite, groups }) => {
      const named = suite === undefined ? {} : { suite };
      if (groups.notRecorded !== undefined && groups.notRecorded !== null) return { ...named, refused: groups.notRecorded };
      const one = isOneTest(groups) ? alone.find((answer) => answer.suite === suite) : undefined;
      return one ?? { ...named, answer: formatTestGroups(groups, (next) => spellingOf(invocation).question(testCompositionTool, { file: next })) };
    }));
  },
};

/** Whether the path is a file the recording holds one case of. */
function isOneTest(groups: TestGroups): boolean {
  return !groups.folder && groups.cases === 1;
}
