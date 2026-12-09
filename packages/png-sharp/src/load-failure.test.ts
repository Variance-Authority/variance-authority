import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { adviceFor } from './libvips.js';
import { sharpLoadAdvice } from './load-failure.js';

/**
 * sharp's binary finds libvips through paths relative to its own folder, not
 * through Node's resolution: first from the package folder beside its own, so
 * a libvips package another sharp placed there wins. sharp pins the libvips package it was built against, so the pair can be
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
    optionalDependencies: {
      '@img/sharp-linux-x64': '0.35.5',
      '@img/sharp-libvips-linux-x64': '1.3.4',
    },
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

/** sharp's own message when its binary could not open the libvips it was linked against. */
const DLOPEN = new Error(
  'Could not load the "sharp" module using the linux-x64 runtime\n' +
    'ERR_DLOPEN_FAILED: libvips-cpp.so.8.18.8: cannot open shared object file: No such file or directory',
);

describe('the advice when sharp does not load', () => {
  it('names the libvips sharp pins, the one beside its binary, and the one-version fix, when they differ', () => {
    const { root, from } = tree('1.2.4');
    const advice = adviceFor(DLOPEN, from);
    expect(advice).toContain('sharp 0.35.5 expects @img/sharp-libvips-linux-x64 1.3.4');
    expect(advice).toContain(`1.2.4 was found at ${join(root, 'node_modules', '@img', 'sharp-libvips-linux-x64')}`);
    expect(advice).toMatch(/one sharp version.*`resolutions` \(yarn\).*`overrides` \(npm\).*`pnpm.overrides` \(pnpm\)/s);
  });

  it('reads the libvips beside the hoisted binary, not one nested beside our sharp (yarn v1)', () => {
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
    write(join(ours, '@img', 'sharp-libvips-linux-x64', 'package.json'), {
      name: '@img/sharp-libvips-linux-x64',
      version: '1.3.4',
      exports: { './package': './package.json' },
    });
    const advice = adviceFor(DLOPEN, join(ours, '..', 'dist', 'index.js'));
    expect(advice).toContain(`1.2.4 was found at ${join(root, 'node_modules', '@img', 'sharp-libvips-linux-x64')}`);
  });

  it('gives the install advice when sharp failed for a reason other than opening libvips', () => {
    const { from } = tree('1.2.4');
    const cpu = new Error(
      'Could not load the "sharp" module using the linux-x64 runtime\nUnsupported CPU: Prebuilt binaries for linux-x64 require v2 microarchitecture',
    );
    expect(adviceFor(cpu, from)).toMatch(/^Install sharp's binary for this platform/);
  });

  it('gives the install advice when the libvips beside the binary is the one sharp pins', () => {
    const { from } = tree('1.3.4');
    expect(adviceFor(DLOPEN, from)).toMatch(/^Install sharp's binary for this platform/);
  });

  it('gives the install advice when the binary has no libvips beside it', () => {
    const { from } = tree(undefined);
    expect(adviceFor(DLOPEN, from)).toMatch(/^Install sharp's binary for this platform/);
  });

  it('gives the install advice on this checkout, whose sharp has no linux-x64 binary installed beside it', () => {
    expect(sharpLoadAdvice(DLOPEN)).toMatch(/^Install sharp's binary for this platform/);
  });

  it('gives the install advice when sharp itself is not installed', () => {
    const root = mkdtempSync(join(tmpdir(), 'png-sharp-load-'));
    roots.push(root);
    expect(adviceFor(DLOPEN, join(root, 'consumer.js'))).toMatch(/^Install sharp's binary for this platform/);
  });
});
