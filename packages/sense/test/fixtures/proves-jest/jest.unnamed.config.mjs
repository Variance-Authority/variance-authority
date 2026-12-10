import { withTestSelection } from '@variance-authority/sense/jest';
import { options, project } from './jest.config.mjs';

// As `jest.projects.config.mjs`, with no name to tell one project's case from the other's.
export default withTestSelection({ rootDir: project.rootDir, projects: [project, { ...project, testEnvironmentOptions: { other: true } }] }, options);
