import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { parseSupport, shareSupport, SUPPORT_VARIABLE, SupportError } from './support.js';

const made: string[] = [];
afterAll(() => {
  for (const directory of made) rmSync(directory, { recursive: true, force: true });
});

/** A checkout whose root config says `config`, or none. */
function checkout(config?: unknown): string {
  const root = mkdtempSync(join(tmpdir(), 'variance-authority-support-'));
  made.push(root);
  execFileSync('git', ['init', '-q'], { cwd: root });
  if (config !== undefined) writeFileSync(join(root, 'variance.config.json'), JSON.stringify(config));
  return root;
}

describe('parseSupport', () => {
  it('answers the names set to true', () => {
    expect(parseSupport({ 'jsdom-node-count': true }, 'variance.config.json')).toEqual(['jsdom-node-count']);
    expect(parseSupport({ 'jsdom-node-count': false }, 'variance.config.json')).toEqual([]);
  });

  it.each([
    [[], /an object/],
    [{ 'happy-dom': true }, /is not one of jsdom-node-count/],
    [{ 'jsdom-node-count': 'yes' }, /true or false/],
  ])('refuses %j', (value, said) => {
    expect(() => parseSupport(value, 'variance.config.json')).toThrow(SupportError);
    expect(() => parseSupport(value, 'variance.config.json')).toThrow(said);
  });
});

describe('shareSupport', () => {
  it('hands the workers what the root config turns on', () => {
    const environment: NodeJS.ProcessEnv = {};
    shareSupport(checkout({ support: { 'jsdom-node-count': true } }), environment);
    expect(environment[SUPPORT_VARIABLE]).toBe('jsdom-node-count');
  });

  it('hands nothing where the config turns nothing on or has no config', () => {
    const off: NodeJS.ProcessEnv = {};
    shareSupport(checkout({ support: { 'jsdom-node-count': false } }), off);
    const none: NodeJS.ProcessEnv = {};
    shareSupport(checkout(), none);
    expect([off, none]).toEqual([{}, {}]);
  });

  it('derives each run again: what an earlier run handed down is not the caller’s answer', () => {
    const environment: NodeJS.ProcessEnv = {};
    shareSupport(checkout({ support: { 'jsdom-node-count': true } }), environment);
    shareSupport(checkout({ support: { 'jsdom-node-count': false } }), environment);
    expect(environment).toEqual({});
  });

  it('keeps a variable the caller set, even an empty one', () => {
    const environment: NodeJS.ProcessEnv = { [SUPPORT_VARIABLE]: '' };
    shareSupport(checkout({ support: { 'jsdom-node-count': true } }), environment);
    expect(environment[SUPPORT_VARIABLE]).toBe('');
  });
});
