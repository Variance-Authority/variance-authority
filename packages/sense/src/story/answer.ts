// compass: variance-authority.reach.story
/**
 * `variance story` for one case, answered by the addon: the route is read, drawn at the finest level that fits and
 * told there (`native/src/story_answer.rs`), so nothing sized by the route — its steps, its lines, its drawings — is
 * ever a JavaScript list. The caller chooses the story and gets back the text to print.
 */

import { resolve } from 'node:path';
import { packageName, packageOf } from '../package-home.js';
import { reader, type StoryAsked } from './decode.js';

/** The answer for the story `asked` names, or why its flags ask for something the route does not hold. */
export function answerStory(asked: StoryAsked): { readonly text: string } | { readonly refused: string } {
  const root = resolve(asked.root);
  // The package a file on the route is in, by the walk every reader shares: the addon asks once per file.
  const named = (file: string): string | undefined => {
    const home = packageOf(root, file);
    return home === undefined ? undefined : packageName(root, home);
  };
  const { text, refused } = reader('storyAnswer')(asked, named);
  return refused == null ? { text: text ?? '' } : { refused };
}
