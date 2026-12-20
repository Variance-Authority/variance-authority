import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOT } from './changelog-tidy.mjs';
import { CLI, REPOSITORY, day, headline, npmTimes, release, tag } from './release-notes.mjs';

/**
 * The body of one version's GitHub release.
 *
 *     node tools/github-release.mjs 0.36.0
 *
 * It lists every change of the version and links the page of its minor line. A
 * GitHub release stands on a tag, and only a published version has one.
 */
const pageOf = (version) => `docs/releases/${version.split('.').slice(0, 2).join('.')}.md`;

/** `paged` says whether the version's minor line has a release page. */
export function body({ version, after, published, changes, paged }) {
  const line = version.split('.').slice(0, 2).join('.');
  const listed = (kind, title) => {
    const rows = changes.filter((change) => change.kind === kind);
    return rows.length === 0 ? [] : [
      '', `## ${title}`, '',
      ...rows.map(({ text, commit, packages }) =>
        `- ${headline(text)} (${packages.map((name) => `\`${name}\``).join(', ')})${commit ? ` ${commit}` : ''}`),
    ];
  };
  return [
    ...(paged
      ? [`**[What ${line} gives you](${REPOSITORY}/blob/main/${pageOf(version)})** is the short version: what you can do with ${line}, and what to change when you upgrade.`, '']
      : []),
    `Published to npm on ${day(published)}.`,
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
    `Every \`@variance-authority/*\` package is published at ${version}. Each change is described in full in the [changelog of the package it names](${REPOSITORY}/tree/main/packages).`,
    ...(after ? ['', `**Every commit:** [${after}...${version}](${REPOSITORY}/compare/${tag(after)}...${tag(version)})`] : []),
  ].join('\n');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [version, ...rest] = process.argv.slice(2);
  if (!/^\d+\.\d+\.\d+$/.test(version ?? '') || rest.length > 0) {
    console.error('usage: node tools/github-release.mjs <0.36.0>');
    process.exit(2);
  }
  const times = npmTimes();
  const { after, changes } = release(version, Object.keys(times));
  const paged = existsSync(join(ROOT, pageOf(version)));
  console.log(body({ version, after, published: times[version], changes, paged }));
}
