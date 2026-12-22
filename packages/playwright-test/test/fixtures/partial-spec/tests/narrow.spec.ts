import { entering, test } from '../src/recorded.js';

// One test that enters another module in each project.
test('folds', async ({ page }, testInfo) => {
  await page.setContent(entering(testInfo.project.name === 'mobile' ? 'removing' : 'adding'));
});

// One that enters nothing, for a run that takes another test in each project.
test('rests', () => {});
