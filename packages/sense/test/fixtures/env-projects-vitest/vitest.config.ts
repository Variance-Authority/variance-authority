import { project, wrapped } from './wrapped.js';

const PROJECTS = {
  // Two projects over one test file, and a third that takes other files.
  flat: [project('mobile'), project('desktop'), wrapped({ name: 'elsewhere', include: ['elsewhere/*.case.ts'] })],
  // Vitest 5 names the nested project `app (mobile)`, and filters it by the name of `app` too.
  nested: [project('desktop'), './app/vitest.config.ts'],
  // The second checks types alone, so it runs no test file its patterns match.
  types: [project('desktop'), wrapped({ name: 'types', include: ['test/*.case.ts'], typecheck: { enabled: true, only: true } })],
};

export default wrapped({ projects: PROJECTS[(process.env['FIXTURE_PROJECTS'] ?? 'flat') as keyof typeof PROJECTS] });
