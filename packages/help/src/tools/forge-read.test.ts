import { describe, expect, it } from 'vitest';
import { remoteOf } from './forge-read.js';

describe('the host and path of a remote URL', () => {
  it.each([
    ['https://github.com/o/r.git', { host: 'github.com', path: 'o/r' }],
    ['https://GitHub.com:8443/o/r/', { host: 'github.com:8443', path: 'o/r' }],
    ['ssh://git@github.com:22/o/r.git', { host: 'github.com', path: 'o/r' }],
    ['ssh://git@GitHub.com/o/r.git', { host: 'github.com', path: 'o/r' }],
    ['git@gitlab.com:group/sub/r.git', { host: 'gitlab.com', path: 'group/sub/r' }],
    ['git@GitHub.com:o/r.git', { host: 'github.com', path: 'o/r' }],
    ['git@[::1]:o/r.git', { host: '[::1]', path: 'o/r' }],
    ['[git@forge.example:2222]:o/r.git', { host: 'forge.example', path: 'o/r' }],
  ])('reads %s as a host and a project path, the host without case', (url, remote) => {
    expect(remoteOf(url)).toEqual(remote);
  });

  it.each([
    '/srv/repos/app.git',
    './app',
    'file:///srv/repos/app.git',
    'C:\\repos\\app',
    'C:/repos/app',
    'ext::ssh -p 2222 forge.example %S app',
    'persistent-https::https://github.com/o/r',
    'https://[o/r.git',
  ])('names no host in %s', (url) => {
    expect(remoteOf(url)).toBeUndefined();
  });
});
