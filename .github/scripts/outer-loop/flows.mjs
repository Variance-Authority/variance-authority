// The three review flows the outer loop drives, each declared rather than
// discovered: which repository carries it, the one edit its pull request makes,
// and what a consumer of that repository should then see.
//
// Every expectation here is a fact about the example at its pinned release.
// When an example changes what it renders, this file changes with it, in the
// same review.


/** The annotation the action's verdict step writes when the run returns 1. */
export const NEEDS_REVIEW = 'variance found changes that need review';

/**
 * A change no subject reaches, for the control pull request: an HTML comment
 * appended to the README, which no route, story or test reads.
 */
export const CONTROL = {
  path: 'README.md',
  append: '\n<!-- outer loop: a change no subject reaches -->\n',
};

export const FLOWS = {
  // Baselines in the Actions cache; a tick of the box in the docket accepts,
  // through the example's `variance-tick.yml`. The one example that also
  // records its unit tests, so the review's comment and the selection are read
  // here.
  cache: {
    repository: 'Variance-Authority/example-storybook',
    needs: 'contents and pull requests: write, and actions: read',
    minutes: 20,
    change: { path: 'src/Panel.jsx', from: 'padding: 20,', to: 'padding: 28,' },
    // `tests` runs the suite and `post` writes the comment, so `post` is waited
    // for: until it finishes there is no comment to read.
    checks: ['variance', 'tests', 'post'],
    gate: 'variance',
    // The docket's marker as 0.42.0's `variance comment --marker` prints it.
    marker: '<!-- variance-authority: pr-docket v2 project=example-storybook -->',
    docket: ['panel--settings', 'src/Panel.jsx'],
    unit: {
      check: 'tests',
      evidence: '<!-- variance-authority: review -->',
      file: 'src/Panel.jsx',
      tests: ['src/Panel.test.jsx'],
      untouched: ['src/Button.test.jsx'],
      selected: 'variance-authority: selected 1 of 2',
    },
    accept: 'tick',
    // The tick workflow answers only a person's edit: the action's tick refuses
    // an edit a bot made, so a GitHub App's token ticks and nothing runs.
    untouched:
      "the tick workflow answers a person's edit, and refuses a bot's. Set VARIANCE_PUSH_TOKEN " +
      'here to a fine-grained token a person with write access on Variance-Authority/example-storybook holds',
  },

  // Baselines committed through git-LFS; a dispatch of the workflow with
  // `accept` on the pull request's branch commits the accepted images back to
  // it, through the action's `commit-baselines`.
  lfs: {
    repository: 'Variance-Authority/example-static-site',
    // The dispatch writes to Actions.
    needs: 'contents, pull requests and actions: write',
    minutes: 15,
    change: { path: 'site/pricing.html', from: '$12 per seat', to: '$14 per seat' },
    checks: ['variance'],
    gate: 'variance',
    marker: '<!-- variance-authority: pr-docket v2 project=example-static-site -->',
    docket: ['pricing'],
    accept: 'dispatch',
    dispatch: { workflow: 'variance.yml', inputs: { accept: 'true' } },
    commit: {
      author: 'github-actions[bot]',
      message: 'chore(variance): regenerate baselines',
      // The layout 0.26.0 writes: `{title}/{name}-{engine}`.
      files: [/^baselines\/pricing-chromium\.webp$/, /^baselines\/pricing-chromium\.json$/],
      // The pair 0.15.0 left on `main`, which an accept may remove.
      // TODO: drop once an accept of pricing reaches the example's `main`.
      removes: [/^baselines\/v1-[0-9a-f]{32}\/pricing\.(?:png|json)$/],
    },
    // The accept commit is pushed with the example's VARIANCE_PUSH_TOKEN; a
    // check on one pushed with GITHUB_TOKEN is held until somebody starts it.
    unchecked:
      'Variance-Authority/example-static-site pushes the accept commit with its own ' +
      'VARIANCE_PUSH_TOKEN secret, and the check on a commit pushed with GITHUB_TOKEN is held until somebody starts it. ' +
      'Set VARIANCE_PUSH_TOKEN there to a token with contents: write on that repository',
  },

  // The deployment owns the baselines and the review. An approval there is not
  // scoped to a branch: it replaces the baseline `main` and every branch compare
  // against, so it is a merge, and the outer loop makes none. The flow ends at
  // what a reviewer would open — the build on the deployment, the check red —
  // and declares no accept.
  tribunal: {
    repository: 'Variance-Authority/example-tribunal',
    needs: 'contents and pull requests: write, and actions: read',
    minutes: 40,
    change: {
      path: 'overlay/stories/ProductCard.stories.jsx',
      from: 'args: { product: products[0] }',
      to: 'args: { product: products[1] }',
    },
    checks: ['variance'],
    gate: 'variance',
    // The example installs 0.15.0.
    marker: '<!-- variance-authority: pr-docket v1 -->',
    docket: ['product-card--control'],
    endpoint: 'https://tribunal-example.variance-authority.dev',
    subjects: [
      'story:product-card--control',
      'story:product-card--control-dark',
      'story:product-card--sale',
      'story:product-card--sale-dark',
    ],
  },
};
