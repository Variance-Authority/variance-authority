/**
 * What this tool offers, written down once.
 *
 * The statement about the product, kept apart from the parser that enforces it
 * and the lexer underneath that. A reader deciding what the tool *does* reads
 * this file and nothing else; `parse.ts` reads it to refuse what is not here,
 * the README shows it verbatim, and a repository check fails if those two ever
 * say different things.
 *
 * Everything is one table per question a reader can ask: which commands exist,
 * which flags each takes, and the synopsis each is printed back in. A command
 * added to one table and not the others does not compile or does not pass, which
 * is the point of them being adjacent rather than derived from each other — the
 * synopsis carries an order and a spelling no list of flags could produce.
 */

import { CARGO_FAILED, EXIT_OPERATOR, EXIT_REVIEW, PYTEST_FAILED } from './exit.js';

export const COMMANDS = [
  'run',
  'index',
  'select',
  'shards',
  'reach',
  'trace',
  'view',
  'covering',
  'grow',
  'coverage',
  'layers',
  'restrictions',
  'review',
  'report',
  'ask',
  'distill',
  'story',
  'watch',
  'daemon',
  'adjudicate',
  'accept',
  'changelog',
  'journeys',
  'push',
  'serve',
  'doctor',
  'init',
  'prune',
  'hook',
  'job',
  'cargo',
  'python',
  'janus',
  'proves',
  'culprit',
  'trial',
  'share',
  'collect',
  'carry',
  'comment',
] as const;

export const DEFAULT_CONFIG = 'variance.config.json';

/** Flags every command that reads configuration takes, listed once so the refusals stay accurate. */
export const GLOBAL = ['--config'] as const;

export const PER_COMMAND: Record<(typeof COMMANDS)[number], readonly string[]> = {
  run: [
    '--profile',
    '--subjects',
    '--shard',
    '--intent',
    '--run',
    '--commit',
    '--since',
    '--against',
    '--suite',
    '--flakes',
    '--exit-zero-on-changes',
  ],
  collect: ['--subjects', '--shard', '--workers', '--out'],
  index: ['--no-git', '--wait', '--follow-ups', '--fast-index'],
  select: ['--since', '--ran-at', '--execution', '--diff', '--suite', '--at-distance', '--format', '--no-git'],
  shards: ['--setup', '--budget', '--max', '--workers', '--since', '--ran-at', '--collected', '--hand', '--at-distance', '--suite', '--unrecorded', '--format'],
  reach: ['--since', '--format', '--whole-files', '--no-git'],
  trace: ['--format', '--suite'],
  view: ['--suite', '--since', '--from', '--concurrent'],
  covering: [
    '--file',
    '--line',
    '--function',
    '--at-distance',
    '--in-package',
    '--hops',
    '--text',
    '--since',
    '--against',
    '--cases',
    '--where',
    '--read',
    '--execution',
    '--suite',
    '--root',
    '--format',
    '--limit',
    '--offset',
  ],
  grow: ['--file', '--function', '--since', '--entered-by', '--execution', '--suite', '--root', '--format', '--limit', '--closes', '--test', '--cites', '--target'],
  report: ['--format', '--embed-images', '--subject', '--exit-zero-on-changes'],
  ask: [
    '--subject',
    '--subjects',
    '--component',
    '--rule',
    '--shape',
    '--claims',
    '--test',
    '--state',
    '--build',
    '--file',
    '--consumer',
    '--element',
    '--files',
    '--since',
    '--area',
    '--roles',
    '--declarations',
    '--budget',
    '--name',
    '--line',
    '--package',
    '--subpath',
    '--query',
    '--map',
    '--under',
    '--above',
    '--inside',
    '--beside',
    '--left-of',
    '--right-of',
    '--on',
    '--from',
    '--to',
    '--imports',
    '--declares',
    '--path',
    '--text',
    '--except-from',
    '--except-to',
    '--except-imports',
    '--except-declares',
    '--except-path',
    '--changed-file',
    '--taint-file',
    '--story',
    '--over',
    '--after',
    '--limit',
    '--offset',
    '--at',
    '--format',
  ],
  distill: ['--test', '--file', '--from', '--execution', '--suite', '--root', '--format'],
  story: ['--file', '--name', '--project', '--label', '--in', '--package', '--around', '--whole', '--page', '--repeats', '--growth', '--amplifiers', '--compare', '--root', '--format'],
  watch: [],
  daemon: [],
  adjudicate: ['--claims', '--exit-zero-on-changes'],
  accept: ['--all', '--include-changed', '--shape', '--by', '--message-file', '--message'],
  changelog: ['--component', '--subject', '--limit', '--since'],
  journeys: ['--all', '--file', '--limit', '--into', '--suite', '--format'],
  coverage: ['--against', '--suite', '--from', '--packages', '--at-distance', '--fan-in', '--at-load', '--module-state', '--deferrable-imports', '--bridges', '--session', '--served', '--root', '--format'],
  layers: ['--against', '--without', '--move', '--to', '--package', '--root', '--format'],
  restrictions: ['--root', '--format'],
  review: ['--coverage', '--fail-on-uncovered', '--fail-on-lost', '--since', '--against', '--suite', '--out', '--from-run', '--artifact', '--root', '--format'],
  push: ['--run', '--commit', '--branch'],
  serve: ['--just-answer'],
  doctor: ['--baselines'],
  init: [],
  prune: [],
  hook: [],
  job: ['--suite', '--complete-on'],
  cargo: ['--suite'],
  python: ['--suite'],
  janus: ['--since', '--file'],
  proves: ['--file', '--name', '--source', '--function'],
  culprit: ['--run', '--records', '--setup', '--format'],
  trial: ['--suite', '--since'],
  share: ['--mainline', '--publish', '--suite', '--collected', '--from-queue', '--format', '--purge-older-than'],
  // `--config` by name: `carry` reads a project only when one is named, so it
  // is configless for the table below and still takes the flag.
  carry: ['--config', '--format', '--head', '--on-conflict', '--expect', '--as-base', '--transform', '--shard'],
  comment: ['--body-file', '--run-url', '--to-accept', '--lost-baselines', '--image-root', '--edits-file', '--diff', '--marker', '--cleared', '--by', '--did-not-run'],
};

export const USAGE = [
  'variance run     [--config <path>] [--profile jsdom|chromium] [--subjects <glob>] [--shard <k>/<n>] [--intent <text>] [--run <id> --commit <sha>] [--since <ref>] [--against <ref>] [--suite <name>] [--flakes] [--exit-zero-on-changes]',
  'variance index   [--no-git] [--wait | --follow-ups | --fast-index]',
  'variance select  [--since <ref> [--ran-at <commit>]] [--execution <journey-file> [--diff <patch>|-] | --suite <name>] [--at-distance <hops>] [--format plain|json|vitest|jest|explain] [--no-git]',
  'variance shards  [--setup <seconds>] [--budget <seconds>] [--max <n>] [--workers <n>] [--since <ref> [--ran-at <commit>] [--collected <file>] [--hand <file>]] [--at-distance <hops>] [--suite <name>] [--unrecorded <n>] [--format text|json]',
  'variance reach   --since <ref> [--format plain|json] [--whole-files] [--no-git]',
  'variance trace   [--format otlp] [--suite <name>]',
  'variance view    [live] [--suite <name>] [--since <days>d|<weeks>w] [--from <path>] [--concurrent]',
  'variance covering --file <path> [--line <n>|<a>-<b>] [--function <name>] [--at-distance <hops>] [--in-package] [--hops] [--text <path>|-] | --since <ref> [--against <record>] [--cases last|<test file>] [--where <name>[=<value>]]... [--read <name>[=<value>]]... [--execution <path> | --suite <name>] [--root <path>] [--format text|refs|json] [--limit <n>] [--offset <n>]',
  'variance grow    --file <path|folder>[,...]... [--function <name>]... | --since <ref> [--file <path>[,...]]... | --entered-by <test file>[:<name>] [--execution <path> | --suite <name>] [--root <path>] [--format text|json] [--limit <n>] [--target <grade>] [--closes <id> --test <file>:<name> [--cites <file>:<line>]]',
  'variance coverage [--suite <name> [--against <record>]] [--from <dir> | --packages] [--at-distance <hops>] [--fan-in] [--at-load] [--module-state] [--deferrable-imports] [--bridges] [--session <name>=<path>]... [--served <dir>] [--root <path>] [--format text|markdown|json|badge|html]',
  'variance layers  [--against <index>] [--without <importer>:<imported>]... [--move <path>... --to <package>] [--package <name>]... [--root <path>] [--format text|markdown|json]',
  'variance restrictions [--root <path>] [--format text|json]',
  'variance review  [--since <ref>] [--against <record>] [--suite <name>] [--coverage] [--fail-on-uncovered] [--fail-on-lost] [--out <dir>] | --from-run <run id or URL> [--artifact <name>] [--root <path>] [--format text|markdown|json|handover]',
  'variance report  [--config <path>] [--format text|json|html [--embed-images]] [--subject <id>] [--exit-zero-on-changes] [<report>...]',
  'variance ask     [--config <path>] [<question>] [--subject <id>] [--subjects <id>[,...]] [--component <name>] [--element <name>] [--rule <id>] [--shape <digest>] [--claims <path>] [--test <id>] [--state <state>] [--build <id>] [--file <path>] [--consumer <path>] [--files <path>[,...]] [--since <span>] [--area <id>] [--roles <folder>] [--declarations] [--budget <tokens|none>] [--name <name>[,...]] [--line <file>:<line>] [--package <name>] [--subpath <subpath>] [--query <words>] [--map <id>] [--under|--above|--inside|--beside|--left-of|--right-of <words>] [--on <words>] [--from <path>] [--to <path>] [--imports <import>] [--declares <regex>] [--path <regex>] [--text <pattern>] [--except-from|--except-to|--except-imports|--except-declares|--except-path <value>] [--changed-file <path>] [--taint-file <path>] [--story] [--over <time>] [--after <date>|<span>] [--limit <n>] [--offset <n>] [--at <address>] [--format text|json] [<report>...]',
  'variance distill [--test <name>] [--file <path> | --from <dir>] [--execution <path> | --suite <name>] [--root <path>] [--format text|json|jsonl]',
  'variance story   [--file <path>] [--name <name>]... [--project <name>] [--label <label>] [--in <file> | --package <name> | --around <step> | --whole | --page <text> | --repeats | --growth | --amplifiers | --compare last|outcome|<a>,<b>,…] [--root <path>] [--format text|json]',
  'variance watch',
  'variance daemon',
  'variance adjudicate [--config <path>] --claims <path> [--exit-zero-on-changes] [<report>...]',
  'variance accept  [--config <path>] <subject>... | --all [--include-changed] | --shape <fingerprint>[,...] [--by <name>] [--message-file <path> [--message <text>]]',
  'variance changelog [--config <path>] [--component <text>] [--subject <id>] [--limit <n>] [--since <rev|instant>]',
  'variance journeys [--config <path> | --suite <name>] [--all] [--file <path>] [--limit <n>] [<shard.bin>... [--into <path>]] | finalize <journey-file> | stitch <shard.bin>... --into <journey-file> | combine <record.bin>... --into <new-record> | inspect <record.bin> [--format text|json]',
  'variance push    [--config <path>] [--run <id>] [--commit <sha>] [--branch <name>] [<report>...]',
  'variance serve   [--config <path>] [--just-answer] # MCP over stdio',
  'variance doctor  [--config <path>] [--baselines]',
  'variance init',
  'variance prune',
  'variance hook',
  'variance job     --suite <name> [--complete-on <exit>] -- <command>...',
  'variance cargo   [--suite <name>] [-- <cargo test argument>...]',
  'variance python  [--suite <name>] [-- <pytest argument>...]',
  'variance janus   --since <ref> --file <path>... -- <command>...',
  'variance proves  --file <path> [--name <name>] [--source <path>] [--function <name>] -- <command>...',
  'variance culprit --run <run id or URL> [--records <artifact pattern>] [--setup <shell command>] [--format text|json] -- <command>...',
  'variance trial   run [--suite <name>] -- <command>... | report [--suite <name>] [--since <window>]',
  'variance share   [--config <path>] [--mainline <branch>] [--publish] [<report>...] | [--suite <name>] [--publish [--collected <path>] [--from-queue <artifact pattern>] | --format text|github] [<record>...] | --purge-older-than <days> [--mainline <branch>]',
  'variance collect [--config <path>] [--subjects <glob>] [--shard <k>/<n>] [--workers <n>] --out <part.json> | merge <part.json>... --out <suite.index>',
  'variance carry   restore [--transform jest [--shard <k>/<n>]] | save | take [<dir>] [--as-base] | keep [<dir>] | hand <dir> | receive <dir> | merge <commit> [--head <sha>] [--on-conflict stay|fail] [--expect <sha>] [--config <path>] [--format text|github]',
  'variance comment [--config <path>] [--body-file <path>] [--run-url <url>] [--to-accept <text>] [--lost-baselines <text>] [--image-root <url>] [--edits-file <path> --diff <path>] [<report>...] | --marker | --cleared [--by <name>] | --did-not-run [--run-url <url>]',
  '',
  '`--version` prints the version of this tool.',
  'exit codes: 0 nothing needs review, 1 changes need review, 2 operator error.',
].join('\n');

/**
 * The flags a command accepts, the configuration ones included where they apply.
 *
 * These read no project configuration: they hold a listener, read evidence a run
 * left behind, answer a repository whose tests another runner runs, or work from
 * the repository root, as `init`, `prune`, `hook`, `job`, `cargo` and `carry` do. `carry` still names
 * `--config`, and reads a project only when one is named.
 */
const CONFIGLESS: readonly string[] = ['watch', 'daemon', 'distill', 'covering', 'grow', 'coverage', 'layers', 'restrictions', 'review', 'story', 'index', 'select', 'shards', 'reach', 'trace', 'view', 'init', 'prune', 'hook', 'job', 'cargo', 'python', 'janus', 'proves', 'culprit', 'trial', 'carry'];

export function flagsFor(command: (typeof COMMANDS)[number]): readonly string[] {
  return CONFIGLESS.includes(command)
    ? PER_COMMAND[command]
    : [...GLOBAL, ...PER_COMMAND[command]];
}

/**
 * The one synopsis line for a command, as `USAGE` prints it.
 *
 * What a refusal about a command shows instead of the whole table. A reader who
 * typed `variance ask --quer` is not choosing a command — they have chosen it,
 * and the other fifteen lines are fifteen things to read past. That matters
 * most to the reader who cannot skim: an agent recovering from a typo should get
 * back the shape of the command it is already running and nothing else.
 *
 * Read out of `USAGE` rather than kept beside it, so there is still exactly one
 * place a synopsis is written.
 */
export function synopsisFor(command: (typeof COMMANDS)[number]): string {
  // The command name, then either padding or the end of the line: `watch` takes
  // no flags and its synopsis is the bare `variance watch`, which a trailing
  // space would miss — and the fallback below would then answer a reader who
  // asked about one command with all sixteen.
  return (
    USAGE.split('\n').find((line) => /^variance (\w+)/.exec(line)?.[1] === command) ?? USAGE
  );
}

/**
 * The commands that can answer `1`, because they reach a verdict about the UI.
 *
 * `run` compares, `report` re-reads what a comparison wrote, and `adjudicate`
 * holds a comparison against a declaration; each of the three ends in `exitFor`
 * or its sibling and can therefore say "changes need review". Every other
 * command returns `0` when it did what was asked and `2` when it could not, and
 * a help text that offered them `1` would describe an outcome the command has no
 * way to produce — `accept` promotes a baseline or refuses, and a reader waiting
 * for its `1` is waiting for a code that is never coming. The commands that answer
 * another code without a verdict about the UI are in {@link OWN_EXIT}.
 */
const REVIEWS: readonly string[] = ['run', 'report', 'adjudicate'];

/**
 * The exit line of each command that answers more than `0` or `2`: a verdict of
 * its own, or the exit of the command it runs. Each code is the constant the
 * command returns, so the line cannot name one the command does not.
 */
export const OWN_EXIT: Partial<Record<(typeof COMMANDS)[number], string>> = {
  review: `exit codes: 0 done, ${EXIT_REVIEW} --fail-on-uncovered counted a changed function no case ran or --fail-on-lost counted a region no longer run, ${EXIT_OPERATOR} operator error.`,
  grow: `exit codes: 0 done, ${EXIT_REVIEW} --closes rejected the test, ${EXIT_OPERATOR} operator error.`,
  restrictions: `exit codes: 0 done, ${EXIT_REVIEW} a rule is broken, ${EXIT_OPERATOR} operator error.`,
  job: `exit codes: the command's own, ${EXIT_OPERATOR} operator error.`,
  trial: `exit codes: the command's own for \`run\`, 0 done for \`report\`, ${EXIT_OPERATOR} operator error.`,
  janus: `exit codes: the command's own, ${EXIT_REVIEW} when it passed without reading a file it was served, ${EXIT_OPERATOR} operator error.`,
  culprit: `exit codes: 0 every failure has a verdict, ${EXIT_REVIEW} one is undecided, ${EXIT_OPERATOR} operator error.`,
  cargo: `exit codes: 0 every test passed, ${CARGO_FAILED} a test or the build failed, ${EXIT_OPERATOR} operator error.`,
  python: `exit codes: 0 every test passed, ${PYTEST_FAILED} pytest did not pass, ${EXIT_OPERATOR} operator error.`,
};

/**
 * What `variance <command> --help` prints: that command, and nothing else.
 *
 * Assembled from the tables above rather than written out a seventeenth time, so a
 * flag added to `PER_COMMAND` appears here the same day. A reader who typed a
 * command has already chosen it; answering with the whole table is answering a
 * question they did not ask, and the exit codes are repeated because they are the
 * part of this tool a CI step consumes and the part nobody remembers — narrowed
 * to the codes *this* command can return, for the reason {@link REVIEWS} gives.
 */
export function helpFor(command: (typeof COMMANDS)[number]): string {
  // No flag list: the synopsis names every flag, and `bin.test.ts` holds it to
  // that. The two flags whose name does not say what they change get one line
  // each; the README section for each command has the rest — Git still names
  // every blob under `--no-git`, and `--whole-files` is the file-by-file graph.
  const flags = flagsFor(command);
  return [
    synopsisFor(command),
    '',
    ...(command === 'layers'
      ? ['Repeat --package to select entry packages and all their repository dependencies (installed packages excluded). Omit it for all packages. Cannot combine with --against.',
         '--without: the layers and cycles there would be without that import, each end a package or a file; repeat it to leave out several.',
         '--move with --to: the layers and cycles there would be with those files, or the files under those folders, in that package.',
         '--against, --without, --move and --package are each asked alone.']
      : []),
    ...(flags.includes('--no-git')
      ? ['--no-git: read file contents from the working tree, not Git\'s object store; the index is the same.']
      : []),
    ...(flags.includes('--wait')
      ? ['--wait: return once the process making the code map, journeys, lexicon and questions has finished, with its lines and its exit.']
      : []),
    ...(flags.includes('--follow-ups')
      ? ['--follow-ups: what that process runs; lets go of the lock the other commands wait on when it is done.']
      : []),
    ...(flags.includes('--fast-index')
      ? ['--fast-index: write the index and stop, for a job that only selects or orders tests. Every other reader, `ask`, `layers` and the MCP server among them, needs a plain `variance index`.']
      : []),
    ...(flags.includes('--workers')
      ? ['--workers: browsers this job opens. Every shard opens its own, so 4 shards × 2 workers is 8 browser worlds.']
      : []),
    ...(flags.includes('--whole-files')
      ? ['--whole-files: walk from every changed file whole, without reading the edit; the list is never shorter.']
      : []),
    ...(flags.includes('--fail-on-uncovered')
      ? ['--fail-on-uncovered: exit 1 when a changed function holds code no case ran, and 2 when the record does not hold the change, or source changed and nothing shows a run of it.']
      : []),
    ...(flags.includes('--fail-on-lost')
      ? ['--fail-on-lost: exit 1 when a suite no longer runs regions its base ran, or no longer loads a file the checkout holds and its base ran. It reads `--coverage`; a base that cannot be read is said on stderr and does not fail.']
      : []),
    REVIEWS.includes(command)
      ? `exit codes: 0 nothing needs review, ${EXIT_REVIEW} changes need review, ${EXIT_OPERATOR} operator error.`
      : OWN_EXIT[command] ?? `exit codes: 0 done, ${EXIT_OPERATOR} operator error.`,
  ].join('\n');
}

/** Whether a word is one of the commands above, narrowed for the parser. */
export function isCommand(value: string): value is (typeof COMMANDS)[number] {
  return (COMMANDS as readonly string[]).includes(value);
}
