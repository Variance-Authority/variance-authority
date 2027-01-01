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
  // Any case, as GitHub compares the inputs in `action.yml`.
  const asked = commentOnEdits.toLowerCase() === 'true';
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

/** What `mayAdd` reads of a branch. */
export const CONVERSATIONS =
  'query($owner: String!, $name: String!, $ref: String!) { repository(owner: $owner, name: $name) { ref(qualifiedName: $ref) { ' +
  'refUpdateRule { requiresConversationResolution } ' +
  'rules(first: 100) { nodes { parameters { ... on PullRequestParameters { requiredReviewThreadResolution } } } } } } }';

/**
 * Whether a comment may be added to a pull request into `branch`. Each opens a
 * conversation, so a workflow that did not ask gets none where a merge waits for
 * those, by branch protection or by a ruleset. `data` and `errors` are GitHub's
 * answer to `CONVERSATIONS`; either source can say so when the other failed.
 */
export function mayAdd(asked, branch, { data, errors = [] }) {
  if (asked) return { add: true };
  const ref = data?.repository?.ref;
  const required =
    ref?.refUpdateRule?.requiresConversationResolution === true ||
    ref?.rules?.nodes?.some((rule) => rule?.parameters?.requiredReviewThreadResolution === true) === true;
  if (required) {
    return {
      add: false,
      say:
        `${branch} requires every conversation to be resolved before a merge, and each comment opens one, ` +
        "so none was added on an edited file; `comment-on-edits: 'true'` adds them",
    };
  }
  if (ref && errors.length === 0) return { add: true };
  const unsaid = errors.map(({ message }) => message).join('; ') || 'it knows no such branch';
  return {
    add: true,
    say:
      `GitHub did not say whether ${branch} requires conversations to be resolved before a merge (${unsaid}), ` +
      "so the edited files are commented on; `comment-on-edits: 'false'` turns these comments off",
  };
}

/** How a missing thing is said: a warning to a workflow that asked for what needs it, and a line in the log to any other. */
export const sayer = (asked, { warn, note }) => (asked ? warn : note);
