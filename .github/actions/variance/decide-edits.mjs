#!/usr/bin/env node
//
// The action's `edits` step: its inputs to `edits-rule.mjs`, and the answer to
// the steps after it.

import { appendFileSync } from 'node:fs';
import { fromInputs, sayer } from './edits-rule.mjs';
import { note, warn } from './forge.mjs';

const { on, asked, lacks } = fromInputs({
  commentOnEdits: process.env['VARIANCE_COMMENT_ON_EDITS'],
  imageRefPrefix: process.env['VARIANCE_IMAGE_REF_PREFIX'],
  against: process.env['VARIANCE_AGAINST'],
  reports: process.env['VARIANCE_REPORTS'],
});

const say = sayer(asked, { warn, note });
for (const line of lacks) say(line);
appendFileSync(process.env['GITHUB_OUTPUT'], `on=${on}\nasked=${asked}\n`);
