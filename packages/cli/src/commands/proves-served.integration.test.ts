import { once } from 'node:events';
import { createServer } from 'node:http';
import { describe, expect, it } from 'vitest';
import { EXIT_CLEAN } from '../exit.js';
import { run } from './ask-packages.fixture.js';
import { freePort, recorded, records, SOURCES, useProvesEnvironment } from './proves.fixture.js';

/** `variance proves` over a test that asks a web server for the code: a run is judged only by the text its own test was served. */

useProvesEnvironment();

const SERVED = ['src/log.mjs', 'src/total.mjs'];

/** The page: it loads each module from `port`, as a browser does, logs, and asserts only the total. */
const page = (port: string): string => `const [{ log }, { total }] = await Promise.all(${JSON.stringify(SERVED)}.map(async (file) =>
  import(\`data:text/javascript;file=\${file},\${encodeURIComponent(await (await fetch(\`http://localhost:\${${port}}/\${file}\`)).text())}\`)));
await new Promise((done) => setTimeout(done, 500));
server.close();
log('adding');
if (total(2, 3) !== 5) process.exit(1);
`;

const server = `import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
const server = createServer((request, response) => response.end(texts[request.url.slice(1)]));
const listen = (port, held) => new Promise((done) => server.once('error', () => held(done)).listen(port, done));
`;
const own = `const texts = Object.fromEntries(${JSON.stringify(SERVED)}.map((file) => [file, readFileSync(file, 'utf8')]));\n`;

/** A check whose server takes another port where \`port\` is held, and whose page still asks the first. */
const movesOn = (port: number): string => `${server}${own}await listen(${port}, (done) => server.listen(0, done));\n${page(String(port))}`;

/** A check whose server stops where `port` is held, started a moment after the run that repeats cases. */
const stopsAt = (port: number): string => `${server}${own}if (process.env.VARIANCE_AUTHORITY_BREAKS === undefined) await new Promise((done) => setTimeout(done, 200));
await listen(${port}, () => process.exit(1));\n${page(String(port))}`;

/** A check that builds into one folder of the checkout, then serves that folder on a port of its own. */
const buildsInto = (folder: string): string => `import { mkdirSync, writeFileSync } from 'node:fs';
${server}mkdirSync('${folder}/src', { recursive: true });
for (const file of ${JSON.stringify(SERVED)}) writeFileSync(\`${folder}/\${file}\`, readFileSync(file, 'utf8'));
await new Promise((done) => setTimeout(done, 500));
const texts = Object.fromEntries(${JSON.stringify(SERVED)}.map((file) => [file, readFileSync(\`${folder}/\${file}\`, 'utf8')]));
await listen(0);
${page('server.address().port')}`;

const asked = (check: string, ...more: string[]): string[] => ['proves', '--file', 'test/total.check.mjs', '--name', 'adds', ...more, '--', ...records('adds', check, { file: 'test/total.check.mjs' })];

const LOG_SURVIVES = '\n  src/log.mjs:1-3  function log  returns nothing  0/1 failed; survived: adds\n';
const TOTAL_FAILS = '\n  src/total.mjs:1-3  function total  returns nothing  1/1 failed\n';

describe('variance proves, over a test that asks a server for the code', () => {
  it('judges each break by its own text where two runs at once meet at one port, though every unbroken run passes', async () => {
    await recorded({ 'test/page.check.mjs': movesOn(await freePort()) });

    const answered = await run(asked('test/page.check.mjs'));

    expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
    expect(answered.out).toContain(LOG_SURVIVES);
    expect(answered.out).toContain(TOTAL_FAILS);
  });

  it('judges each break by its own text where two runs at once build into one folder', async () => {
    await recorded({ 'test/page.check.mjs': buildsInto('built') });

    const answered = await run(asked('test/page.check.mjs'));

    expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
    expect(answered.out).toContain(LOG_SURVIVES);
    expect(answered.out).toContain(TOTAL_FAILS);
  });

  it('judges the one break of an ask whose unbroken run met the run that repeats cases', async () => {
    await recorded({ 'test/page.check.mjs': stopsAt(await freePort()) });

    const answered = await run(asked('test/page.check.mjs', '--source', 'src/total.mjs'));

    expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
    expect(answered.out).toContain(TOTAL_FAILS);
  });

  it('says no run was served its own text where a server was up before the ask, and judges the breaks once it is down', async () => {
    const port = await freePort();
    await recorded({ 'test/page.check.mjs': movesOn(port) });
    const up = createServer((request, response) => response.end(SOURCES[request.url!.slice(1)])).listen(port);
    await once(up, 'listening');

    const before = await run(asked('test/page.check.mjs'));
    up.closeAllConnections();
    up.close();
    await once(up, 'close');
    const after = await run(asked('test/page.check.mjs'));

    expect([before.code, before.err]).toEqual([EXIT_CLEAN, '']);
    for (const region of ['src/log.mjs:1-3  function log', 'src/total.mjs:1-3  function total']) {
      expect(before.out).toContain(`\n  ${region}  returns nothing  not broken: no test ran over its own run's text of the file, as when a server was up before the ask, so the break was not run\n`);
    }
    expect(after.out).toContain(LOG_SURVIVES);
    expect(after.out).toContain(TOTAL_FAILS);
  });
});
