// compass: variance-authority.reach.story
/** What the addon offers the story reading: its decoder, the callers that multiply work and a family's sizes. */

import type { NativeStoryAmplifiers } from './amplifiers.js';
import type { NativeStoryReader } from './decode.js';
import type { NativeStorySized } from './sized.js';

export interface NativeStory extends NativeStoryAmplifiers, NativeStorySized, NativeStoryReader {}
