import { withTestSelection } from '@variance-authority/sense/jest';
import { options, project } from './jest.config.mjs';

// Two projects that both run every test file.
export default withTestSelection(
  { rootDir: project.rootDir, projects: [{ ...project, displayName: 'one' }, { ...project, displayName: 'two', globals: { STRICT: true } }] },
  options,
);
