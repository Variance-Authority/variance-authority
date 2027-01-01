#!/usr/bin/env node
//
// The pull request's own diff, for `variance comment --diff`.
//
//   node pull-diff.mjs <file to write>
//
// From GitHub and not from git: the checkout is usually the pull request merged
// into its base, where other commits have moved the lines a comment goes on.
// Without the file this run writes no comment on an edited file and leaves those
// that are there, so a failure is a warning. A token that may not read it is one
// only to a workflow that asked for the comments: it can have written none.

import { writeFileSync } from 'node:fs';
import { event, forge, note, warn } from './forge.mjs';

const { pages } = forge(
  process.env['VARIANCE_ON_EDITS'] === 'true'
    ? {}
    : {
        refused(method, url, status) {
          note(`no edited file is commented on: ${method} ${url} was refused (${status})`);
          process.exit(0);
        },
      },
);

try {
  const { pull_request: pull } = event();
  if (pull !== undefined) {
    let diff = '';
    let listed = 0;
    for await (const page of pages(`pulls/${pull.number}/files`)) {
      listed += page.length;
      // A file too large to show has no patch. Both sides take the new name, which is the one a comment is put on.
      for (const { filename, patch } of page) {
        if (patch !== undefined) diff += `diff --git a/${filename} b/${filename}\n--- a/${filename}\n+++ b/${filename}\n${patch}\n`;
      }
    }
    // GitHub lists 3000 files at most, and a file it left out is not a file without lines.
    if (listed < pull.changed_files) throw new Error(`GitHub listed ${listed} of the ${pull.changed_files} files it changes`);
    writeFileSync(process.argv[2], diff);
  }
} catch (error) {
  warn(`the pull request's diff could not be read, so this run leaves the comments on the edited files as they are: ${error.message}`);
}
