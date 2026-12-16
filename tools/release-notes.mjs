import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOT, changelogs } from './changelog-tidy.mjs';

/**
 * What one release changed, gathered from every package's changelog.
 *
 *     node tools/release-notes.mjs 0.36             # what the release page is written from
 *     node tools/release-notes.mjs 0.36.0 --github  # the body of the GitHub release
 *
 * A change that touched six packages is written in six changelogs, and a version
 * that was never published is a heading nobody could install. So the entries are
 * listed once each, with the packages they name, and a release counts everything
 * since the last version that was published.
 *
 * `.agents/references/release-notes.md` says how a page is written from this.
 */
const REPOSITORY = 'https://github.com/Variance-Authority/variance-authority';
const CLI = '@variance-authority/cli';

/** `1` when `a` is the later version, `-1` when it is the earlier, `0` when equal. */
export function compareVersions(a, b) {
  const [left, right] = [a, b].map((version) => version.split('.').map(Number));
  for (let i = 0; i < 3; i += 1) {
    if (left[i] !== right[i]) return left[i] > right[i] ? 1 : -1;
  }
  return 0;
}

/**
 * The published versions a page or a release covers, and the published version before them.
 *
 * `asked` is a minor line (`0.5`), which covers its patches, or one version (`0.5.4`).
 */
export function span(asked, published) {
  const sorted = [...published].sort(compareVersions);
  const covered = sorted.filter((version) => version === asked || version.startsWith(`${asked}.`));
  if (covered.length === 0) {
    throw new Error(`${asked} was never published. The last published version is ${sorted.at(-1)}.`);
  }
  return { covered, after: sorted[sorted.indexOf(covered[0]) - 1] };
}

/** Every entry of one changelog, with the version and the kind of change it is listed under. */
export function entriesIn(text) {
  const entries = [];
  let version;
  let kind;
  let entry;
  for (const line of text.split('\n')) {
    const heading = /^(#{2,3}) (.+)$/.exec(line);
    if (heading) {
      entry = undefined;
      if (heading[1] === '##') [version, kind] = [heading[2].trim(), undefined];
      else kind = heading[2].replace(/ Changes$/, '').toLowerCase();
      continue;
    }
    const opened = /^- (?:([0-9a-f]{7,40}): )?(.*)$/.exec(line);
    if (opened && version && kind) {
      entry = { version, kind, commit: opened[1], lines: [opened[2]] };
      entries.push(entry);
    } else if (entry) entry.lines.push(line.replace(/^ {2}/, ''));
  }
  return entries.map(({ lines, ...rest }) => ({ ...rest, text: lines.join('\n').trim() }));
}

/** The entries after one version and up to another, each once, with every package that lists it. */
export function changesBetween(logs, after, upto) {
  const changes = new Map();
  for (const { name, text } of logs) {
    for (const entry of entriesIn(text)) {
      if (after && compareVersions(entry.version, after) <= 0) continue;
      if (compareVersions(entry.version, upto) > 0) continue;
      const known = changes.get(entry.text);
      if (known) known.packages.push(name);
      else changes.set(entry.text, { ...entry, packages: [name] });
    }
  }
  return [...changes.values()].sort((a, b) => compareVersions(a.version, b.version));
}

/** The first line of an entry when it is a headline, else its first sentence. */
export function headline(text) {
  const opening = text.split(/\n\s*\n/)[0].replace(/\s+/g, ' ');
  return (/^.+?[.:](?= [A-Z`*]|$)/.exec(opening)?.[0] ?? opening).replace(/[.:]$/, '');
}

/** The lead and the upgrade section of a release page. */
export function fromPage(page) {
  const [, lead = ''] = page.split(/\n\s*\n/);
  const upgrade = /^## Before you upgrade\n([\s\S]*?)(?=^## |^---$|(?![\s\S]))/m.exec(page)?.[1];
  return { lead: lead.trim(), upgrade: upgrade?.trim() };
}

/** A release page's relative links, as a reader on GitHub's releases page can open them. */
export function absoluteLinks(markdown) {
  return markdown.replace(/\]\((?!https?:|#)([^)\s]+)\)/g, (_, target) =>
    `](${new URL(target, `${REPOSITORY}/blob/main/docs/releases/`)})`);
}

const tag = (version) => encodeURIComponent(`${CLI}@${version}`);
const day = (time) => new Date(time).toLocaleDateString('en-GB', { dateStyle: 'long', timeZone: 'UTC' });

function npmTimes() {
  const times = JSON.parse(execFileSync('npm', ['view', CLI, 'time', '--json'], { encoding: 'utf8' }));
  return Object.fromEntries(Object.entries(times).filter(([version]) => /^\d+\.\d+\.\d+$/.test(version)));
}

function forTheWriter({ covered, after, times, changes }) {
  return [
    ...covered.map((version) => `${version}, released ${day(times[version])}. ${REPOSITORY}/releases/tag/${tag(version)}`),
    `${changes.length} changes since ${after ?? 'the start'}.`,
    ...changes.flatMap((change) => [
      '',
      `### ${change.version} ${change.kind} · ${change.commit ?? 'no commit'} · ${change.packages.join(', ')}`,
      '',
      change.text,
    ]),
  ].join('\n');
}

function forGitHub({ version, after, times, changes }) {
  const line = version.split('.').slice(0, 2).join('.');
  const path = join(ROOT, 'docs/releases', `${line}.md`);
  const opens = !after || !after.startsWith(`${line}.`);
  const { lead, upgrade } = opens && existsSync(path) ? fromPage(readFileSync(path, 'utf8')) : {};
  const listed = (kind, title) => {
    const rows = changes.filter((change) => change.kind === kind);
    return rows.length === 0 ? [] : [
      '', `## ${title}`, '',
      ...rows.map(({ text, commit, packages }) =>
        `- ${headline(text)} (${packages.map((name) => `\`${name}\``).join(', ')})${commit ? ` ${commit}` : ''}`),
    ];
  };
  return [
    ...(lead ? [absoluteLinks(lead), ''] : []),
    `Published to npm on ${day(times[version])}.`,
    ...(upgrade ? ['', '## Before you upgrade', '', absoluteLinks(upgrade)] : []),
    ...listed('major', 'Major changes'),
    ...listed('minor', 'Minor changes'),
    ...listed('patch', 'Patch changes'),
    ...(changes.length === 0 ? ['', 'No change in this version is described in a changelog.'] : []),
    '',
    '## Install',
    '',
    '```bash',
    `npm install --save-dev ${CLI}@${version}`,
    '```',
    '',
    `Every \`@variance-authority/*\` package is published at ${version}. Each change is described in full in the [changelog of the package it names](${REPOSITORY}/tree/${tag(version)}/packages).`,
    ...(after ? ['', `**Every commit:** [${after}...${version}](${REPOSITORY}/compare/${tag(after)}...${tag(version)})`] : []),
  ].join('\n');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [asked, format] = process.argv.slice(2);
  if (!/^\d+\.\d+(?:\.\d+)?$/.test(asked ?? '') || (format && format !== '--github')) {
    console.error('usage: node tools/release-notes.mjs <0.36 | 0.36.0> [--github]');
    process.exit(2);
  }
  const times = npmTimes();
  const { covered, after } = span(asked, Object.keys(times));
  const logs = changelogs().filter(({ at }) => existsSync(at)).map(({ name, at }) => ({
    name,
    text: readFileSync(at, 'utf8'),
  }));
  const changes = changesBetween(logs, after, covered.at(-1));
  console.log(format
    ? forGitHub({ version: covered.at(-1), after, times, changes })
    : forTheWriter({ covered, after, times, changes }));
}
