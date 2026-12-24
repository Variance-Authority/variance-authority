/**
 * Every page of the review surface, over the recorded builds.
 *
 * `ReviewApp` as the browser entry mounts it, given the route instead of reading
 * the address bar, and a navigate that goes nowhere: a story is one page, and a
 * click that rewrote the frame's history would leave the next story somewhere
 * else.
 */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { ReviewApp } from '../src/ui/review.js';
import type { Compared, Route } from '../src/ui/route.js';
import { BASE, CHANGED, SOURCE, replayClient, replayed, subjectOf } from './replay.js';

const client = replayClient();
const PRIMARY = 'story:case-surface--button-primary';

const meta = {
  title: 'Tribunal/Pages',
  component: ReviewApp,
  parameters: { page: true },
  args: { client, reviewer: 'marina', onNavigate: () => {} },
  play: replayed,
} satisfies Meta<typeof ReviewApp>;

export default meta;
type Story = StoryObj<typeof meta>;

const at = (route: Route): Story => ({ args: { route } });

export const Builds = at({ page: 'builds' });
export const Docket = at({ page: 'build', build: CHANGED });
export const DocketFromPullRequest: Story = {
  args: {
    route: { page: 'build', build: CHANGED },
    client: { ...client, build: async (build) => ({ ...(await client.build(build)), source: SOURCE }) },
  },
};
export const FirstRun = at({ page: 'build', build: 'ci-101' });
export const Change = at({ page: 'change', build: CHANGED, change: 'Button' });
export const SubjectPending = at({ page: 'subject', build: CHANGED, subject: 'story:case-surface--composed' });
export const SubjectApproved = at({ page: 'subject', build: CHANGED, subject: 'story:case-surface--button-primary' });
export const SubjectUnchanged = at({ page: 'subject', build: CHANGED, subject: 'story:case-surface--loading' });
export const Run = at({ page: 'run', build: CHANGED });
export const Catalog = at({ page: 'catalog' });
export const CatalogSearch = at({ page: 'catalog', query: 'button' });
export const Map = at({ page: 'map' });
export const MapUnpublished = at({ page: 'map', line: 'trunk' });
export const Notes = at({ page: 'notes' });
export const NotesSearch = at({ page: 'notes', query: 'padding', state: 'noted' });
const afterOf = (build: string, subject: string): Compared => ({
  subject,
  picture: subjectOf(build, subject).pictures!.after!,
  from: `after:${build}`,
});
export const CompareVersions = at({
  page: 'compare',
  a: afterOf(BASE, PRIMARY),
  b: afterOf(CHANGED, PRIMARY),
});
export const CompareDifference: Story = {
  ...CompareVersions,
  play: async (context) => {
    await replayed();
    [...context.canvasElement.querySelectorAll<HTMLButtonElement>('.va-modes button')]
      .find((each) => each.textContent === 'difference')
      ?.click();
    await replayed();
  },
};
export const CompareVariants = at({
  page: 'compare',
  a: afterOf(CHANGED, PRIMARY),
  b: afterOf(CHANGED, 'story:case-surface--button-secondary'),
});
export const CompareExpired = at({
  page: 'compare',
  a: { subject: PRIMARY, picture: 'expired', from: 'before:ci-100' },
  b: afterOf(CHANGED, PRIMARY),
});
export const Changelog = at({ page: 'changelog' });
