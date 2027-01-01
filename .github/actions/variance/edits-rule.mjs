// Whether the edited files get comments, and what is said where they do not. The
// one place that decides it: the action's steps and scripts hand over what they
// read, and do what is answered.

/**
 * From the action's inputs, as the workflow wrote them. `on` runs the steps that
 * write the comments, `asked` says the workflow set the input itself, and `lacks`
 * is a line for each thing the job is without.
 *
 * A job that asked and has no run that follows the edits still goes on: that
 * brings the comments an earlier run left up to date.
 */
export function fromInputs({ commentOnEdits, imageRefPrefix, against, reports }) {
  const asked = commentOnEdits === 'true';
  if (!asked && commentOnEdits !== '') return { on: false, asked, lacks: [] };

  const pictures = imageRefPrefix !== '';
  // A merge of reports follows no edits, whatever `against` says.
  const follows = against !== '' && reports === '';
  return {
    on: pictures && (follows || asked),
    asked,
    lacks: [
      ...(pictures ? [] : ['comment-on-edits comments on no file without pictures; set image-ref-prefix, such as refs/variance/project']),
      ...(follows ? [] : ['comment-on-edits comments on no file without a run that follows the edits; set against, such as origin/main, on the job that renders']),
    ],
  };
}

/**
 * Whether a comment may be added to a pull request into `branch`, for a workflow
 * that did not ask. Each opens a conversation, so none is where `required` says a
 * merge waits for those. `unsaid` is why GitHub did not say, and then they are.
 */
export function unasked(branch, { required, unsaid }) {
  if (required) {
    return {
      add: false,
      say:
        `${branch} requires every conversation to be resolved before a merge, and each comment opens one, ` +
        "so none was added on an edited file; `comment-on-edits: 'true'` adds them",
    };
  }
  if (unsaid === undefined) return { add: true };
  return {
    add: true,
    say:
      `GitHub did not say whether ${branch} requires conversations to be resolved before a merge (${unsaid}), ` +
      "so the edited files are commented on; `comment-on-edits: 'false'` turns these comments off",
  };
}
