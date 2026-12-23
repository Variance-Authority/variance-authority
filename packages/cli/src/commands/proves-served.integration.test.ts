/// <depends path="./proves-recorder.fixture.mjs" />
import { once } from 'node:events';
import { createServer } from 'node:http';
import { describe, expect, it, vi } from 'vitest';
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

/**
 * A check whose server runs the code, as an API does, and answers with what it returns. It takes another port where `port` is held, and the check still asks the first.
 * The server of the run that breaks `later` starts a moment later, so where two runs meet it is the one that moves on. `first` runs in the check's own process.
 */
const answersAt = (port: number, { later = 'src/total.mjs', first = '', answers = 'response.end(String(total(2, 3)))' }: { later?: string; first?: string; answers?: string } = {}): string => `import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { log } from '../src/log.mjs';
import * as sums from '../src/total.mjs';
const { total } = sums;
if (readFileSync('${later}', 'utf8') !== ${JSON.stringify(SOURCES)}['${later}']) await new Promise((done) => setTimeout(done, 300));
${first}
const server = createServer((request, response) => { log('adding'); ${answers}; });
await new Promise((done) => server.once('error', () => server.listen(0, done)).listen(${port}, done));
const answer = await (await fetch('http://localhost:${port}')).text();
await new Promise((done) => setTimeout(done, 700));
server.closeAllConnections();
server.close();
if (answer !== '5') process.exit(1);
`;

/** A check that stops in every broken run before it loads the code, as where another program took its port after the unbroken runs. */
const stopsUnloaded = `import { readFileSync } from 'node:fs';
const whole = ${JSON.stringify(SERVED.map((file) => SOURCES[file]))};
if (${JSON.stringify(SERVED)}.some((file, at) => readFileSync(file, 'utf8') !== whole[at])) process.exit(1);
const [{ log }, { total }] = await Promise.all([import('../src/log.mjs'), import('../src/total.mjs')]);
log('adding');
if (total(2, 3) !== 5) process.exit(1);
`;

/** A server up at `port` before the ask, and what takes it down. */
const upAt = async (port: number, answer: (path: string) => string | undefined): Promise<() => Promise<void>> => {
  const up = createServer((request, response) => response.end(answer(request.url!.slice(1)))).listen(port);
  await once(up, 'listening');
  return async () => {
    up.closeAllConnections();
    up.close();
    await once(up, 'close');
  };
};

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

  it('judges by a test that every unbroken run met at a held port, though another test of the file ended clean in each', async () => {
    const holds = `import { once } from 'node:events';
import { createServer } from 'node:net';
import { sign } from '../src/sign.mjs';
if (process.env.VARIANCE_AUTHORITY_BREAKS === undefined) await new Promise((done) => setTimeout(done, 200));
const server = createServer().once('error', () => process.exit(1)).listen(${await freePort()});
await once(server, 'listening');
await new Promise((done) => setTimeout(done, 500));
server.close();
sign(-2);
if (sign(5) !== 1) process.exit(1);
`;
    await recorded({ 'test/holds.check.mjs': holds });

    const answered = await run(['proves', '--file', 'test/sign.check.mjs', '--source', 'src/sign.mjs', '--', ...records('signs', 'test/holds.check.mjs', { file: 'test/sign.check.mjs', also: [['skips', 'test/sign-skips.mjs']] })]);

    expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
    expect(answered.out).toContain('\n  src/sign.mjs:2-4  branch in sign  skipped  0/1 failed; survived: signs\n');
    expect(answered.out).toContain('\n  src/sign.mjs:2-4  branch in sign  always taken  2/2 failed\n');
  });

  it('judges each break by its own text where the server runs the code, and the run that moved on only loaded it', async () => {
    await recorded({ 'test/page.check.mjs': answersAt(await freePort()) });

    const answered = await run(asked('test/page.check.mjs'));

    expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
    expect(answered.out).toContain(LOG_SURVIVES);
    expect(answered.out).toContain(TOTAL_FAILS);
  });

  it('does not take a stop for a test\'s own where another test of the file ran the code', async () => {
    const unit = `import { log } from '../src/log.mjs';\nlog('unit');\n`;
    await recorded({ 'test/page.check.mjs': answersAt(await freePort(), { later: 'src/log.mjs' }), 'test/unit.check.mjs': unit });

    const answered = await run(['proves', '--file', 'test/total.check.mjs', '--name', 'adds', '--', ...records('adds', 'test/page.check.mjs', { file: 'test/total.check.mjs', also: [['unit', 'test/unit.check.mjs']] })]);

    expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
    expect(answered.out).toContain(LOG_SURVIVES);
    expect(answered.out).toContain(TOTAL_FAILS);
  });

  it('reads a break as hung, and runs it no second time, where its test waited on another run\'s server, which never answered', async () => {
    await recorded({ 'test/page.check.mjs': answersAt(await freePort(), { later: 'src/log.mjs', answers: 'if (total(2, 3) === 5) response.end(\'5\')' }) });

    const answered = await run(asked('test/page.check.mjs'));

    expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
    expect(answered.out).toContain('\n  src/log.mjs:1-3  function log  returns nothing  0/1 failed; 1 hung\n');
    expect(answered.out).toContain('\n  src/total.mjs:1-3  function total  returns nothing  0/1 failed; 1 hung\n');
  });

  it('does not judge a region its test never entered, though it ran another of the file, and judges it once the server up before is down', async () => {
    vi.stubEnv('PROVES_REGIONS', JSON.stringify({ 'src/log.mjs': ['log entry'], 'src/total.mjs': ['total entry', 'other entry'] }));
    const port = await freePort();
    const source = `${SOURCES['src/total.mjs']}export function other() {\n  return 1;\n}\n`;
    await recorded({ 'test/page.check.mjs': answersAt(port, { first: 'sums.other();' }), 'src/total.mjs': source });
    const down = await upAt(port, () => '5');

    const before = await run(asked('test/page.check.mjs'));
    await down();
    const after = await run(asked('test/page.check.mjs'));

    expect(before.out).toContain('\n  src/total.mjs:1-3  function total  returns nothing  0/1 failed; 1 not judged\n');
    expect(after.out).toContain(TOTAL_FAILS);
  });

  it('takes nothing from a run that stopped before it loaded its text, in a break or in the canary', async () => {
    await recorded({ 'test/page.check.mjs': stopsUnloaded });

    const answered = await run(asked('test/page.check.mjs'));

    expect(answered.out).toContain('\n  src/log.mjs:1-3  function log  returns nothing  0/1 failed; 1 not judged\n');
    expect(answered.out).toContain('\n  src/total.mjs:1-3  function total  returns nothing  0/1 failed; 1 not judged\n');
    expect(answered.out).toContain('The canary said nothing, so no survivor is vouched for: its run left no record that adds ran over its text.');
  });

  it.each([
    { serves: 'the files its test runs', check: movesOn, answer: (path: string) => SOURCES[path] },
    { serves: 'what the code answers', check: answersAt, answer: () => '5' },
  ])('judges no break where a server was up before the ask and served $serves, and judges the breaks once it is down', async ({ check, answer }) => {
    const port = await freePort();
    await recorded({ 'test/page.check.mjs': check(port) });
    const down = await upAt(port, answer);

    const before = await run(asked('test/page.check.mjs'));
    await down();
    const after = await run(asked('test/page.check.mjs'));

    expect([before.code, before.err]).toEqual([EXIT_CLEAN, '']);
    for (const region of ['src/log.mjs:1-3  function log', 'src/total.mjs:1-3  function total']) {
      expect(before.out).toContain(`\n  ${region}  returns nothing  0/1 failed; 1 not judged\n`);
    }
    expect(before.out).toContain('The canary said nothing, so no survivor is vouched for: its run left no record that adds ran over its text.');
    expect(after.out).toContain(LOG_SURVIVES);
    expect(after.out).toContain(TOTAL_FAILS);
  });
});
