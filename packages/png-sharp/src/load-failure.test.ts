import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { sharpLoadAdvice } from './load-failure.js';

/**
 * sharp's binary finds libvips through paths relative to its own folder, not
 * through Node's resolution, so a libvips package another sharp placed nearer
 * wins. sharp pins the libvips package it was built against, so the pair can be
 * read without loading either.
 */

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

function write(path: string, json: object): void {
  mkdirSync(join(path, '..'), { recursive: true });
  writeFileSync(path, JSON.stringify(json));
}

/** A checkout holding sharp `version`, its binary, and the libvips package `libvips` beside the binary. */
function tree(libvips: string | undefined): { root: string; from: string } {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'png-sharp-load-')));
  roots.push(root);
  const modules = join(root, 'node_modules');
  write(join(modules, 'sharp', 'package.json'), {
    name: 'sharp',
    version: '0.35.5',
    main: './lib/index.js',
    optionalDependencies: { '@img/sharp-linux-x64': '0.35.5', '@img/sharp-libvips-linux-x64': '1.3.4' },
  });
  mkdirSync(join(modules, 'sharp', 'lib'));
  writeFileSync(join(modules, 'sharp', 'lib', 'index.js'), '');
  write(join(modules, '@img', 'sharp-linux-x64', 'package.json'), {
    name: '@img/sharp-linux-x64',
    version: '0.35.5',
    exports: { './package': './package.json' },
  });
  if (libvips !== undefined) {
    write(join(modules, '@img', 'sharp-libvips-linux-x64', 'package.json'), {
      name: '@img/sharp-libvips-linux-x64',
      version: libvips,
      exports: { './package': './package.json' },
    });
  }
  return { root, from: join(root, 'consumer.js') };
}

describe('sharpLoadAdvice', () => {
  it('names the libvips sharp pins, the one its binary opens, and the one-version fix, when they differ', () => {
    const { root, from } = tree('1.2.4');
    const advice = sharpLoadAdvice({ from, platform: 'linux-x64' });
    expect(advice).toContain('sharp 0.35.5 expects @img/sharp-libvips-linux-x64 1.3.4');
    expect(advice).toContain(`1.2.4 was found at ${join(root, 'node_modules', '@img', 'sharp-libvips-linux-x64')}`);
    expect(advice).toMatch(/one sharp version.*`resolutions`.*`overrides`/s);
  });

  it('finds the hoisted libvips another sharp left, when ours is nested under this package (yarn v1)', () => {
    const { root } = tree('1.2.4');
    const ours = join(root, 'node_modules', '@variance-authority', 'png-sharp', 'node_modules');
    write(join(ours, 'sharp', 'package.json'), {
      name: 'sharp',
      version: '0.35.5',
      main: './lib/index.js',
      optionalDependencies: { '@img/sharp-libvips-linux-x64': '1.3.4' },
    });
    mkdirSync(join(ours, 'sharp', 'lib'));
    writeFileSync(join(ours, 'sharp', 'lib', 'index.js'), '');
    write(join(ours, '@img', 'sharp-linux-x64', 'package.json'), {
      name: '@img/sharp-linux-x64',
      version: '0.35.5',
      exports: { './package': './package.json' },
    });
    const advice = sharpLoadAdvice({ from: join(ours, '..', 'dist', 'index.js'), platform: 'linux-x64' });
    expect(advice).toContain(`1.2.4 was found at ${join(root, 'node_modules', '@img', 'sharp-libvips-linux-x64')}`);
  });

  it('gives the install advice when the libvips beside the binary is the one sharp pins', () => {
    const { from } = tree('1.3.4');
    expect(sharpLoadAdvice({ from, platform: 'linux-x64' })).toMatch(/^Install sharp's binary for this platform/);
  });

  it('gives the install advice when the binary has no libvips beside it', () => {
    const { from } = tree(undefined);
    expect(sharpLoadAdvice({ from, platform: 'linux-x64' })).toMatch(/^Install sharp's binary for this platform/);
  });

  it('gives the install advice on this checkout, where the sharp this package loads has its own libvips', () => {
    expect(sharpLoadAdvice()).toMatch(/^Install sharp's binary for this platform/);
  });

  it('gives the install advice when sharp itself is not installed', () => {
    const root = mkdtempSync(join(tmpdir(), 'png-sharp-load-'));
    roots.push(root);
    expect(sharpLoadAdvice({ from: join(root, 'consumer.js'), platform: 'linux-x64' })).toMatch(
      /^Install sharp's binary for this platform/,
    );
  });
});
