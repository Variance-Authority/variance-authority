#!/usr/bin/env node
//
// The pull request's own diff, for `variance comment --diff`.
//
//   node pull-diff.mjs <file to write>
//
// From GitHub and not from git: the checkout is usually the pull request merged
// into its base, where other commits have moved the lines a comment goes on.
// Without the file the comments go on whole files, so a failure is a warning.

import { readFileSync, writeFileSync } from 'node:fs';
import { forge, warn } from './forge.mjs';

const { pages } = forge();

try {
  const { pull_request: pull } = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
  if (pull !== undefined) {
    let diff = '';
    for await (const page of pages(`pulls/${pull.number}/files`)) {
      // A file too large to show has no patch. Both sides take the new name, which is the one a comment is put on.
      for (const { filename, patch } of page) {
        if (patch !== undefined) diff += `diff --git a/${filename} b/${filename}\n--- a/${filename}\n+++ b/${filename}\n${patch}\n`;
      }
    }
    writeFileSync(process.argv[2], diff);
  }
} catch (error) {
  warn(`the pull request's diff could not be read, so the comments on the edited files name no line: ${error.message}`);
}
