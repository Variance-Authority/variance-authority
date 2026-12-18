// compass: variance-authority.reach.story
/**
 * `variance story` for one case, answered by the addon: the route is read, drawn at the finest level that fits and
 * told there (`native/src/story_answer.rs`), so nothing sized by the route — its steps, its lines, its drawings — is
 * ever a JavaScript list. The caller chooses the story and gets back the text to print.
 */

import { reader, type StoryAsked } from './decode.js';

export type { StoryAsked } from './decode.js';

/** The answer for the story `asked` names, or why its flags ask for something the route does not hold. */
export function answerStory(asked: StoryAsked): { readonly text: string } | { readonly refused: string } {
  const { text, refused } = reader('storyAnswer')(asked);
  return refused == null ? { text: text ?? '' } : { refused };
}
