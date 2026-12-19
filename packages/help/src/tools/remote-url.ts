/**
 * Where a remote URL points: the host and project path a forge knows the
 * repository by, or that it is on this machine.
 */

// compass: variance-authority.report.agent-surface

/** The host and project path of a remote's URL. */
export interface Remote {
  readonly host: string;
  readonly path: string;
}

/**
 * Where a remote URL points, as git reads it: a host and the project path
 * after it, from a `scheme://` URL other than `file://` or the scp-like
 * `[user@]host:path`, whose colon comes before any slash, the host without
 * case; `local` for a path, a Windows drive path or a `file://` URL; and
 * `unknown` for a remote helper's `<transport>::<address>` or a URL that does
 * not parse. An HTTP(S) URL's port is part of the host a forge knows it by; an
 * SSH port, scp-like `[host:port]:path` included, is not.
 */
export function remoteAt(url: string): Remote | 'local' | 'unknown' {
  const path = (rest: string): string => rest.replace(/^\/+/u, '').replace(/\/+$/u, '').replace(/\.git$/u, '');
  if (/^[a-z][a-z0-9+.-]*::/iu.test(url)) return 'unknown';
  const scheme = /^([a-z][a-z0-9+.-]*):\/\//iu.exec(url);
  if (scheme !== null) {
    if (scheme[1]?.toLowerCase() === 'file') return 'local';
    try {
      const parsed = new URL(url);
      const host = (/^https?:$/u.test(parsed.protocol) ? parsed.host : parsed.hostname).toLowerCase();
      return parsed.hostname === '' ? 'unknown' : { host, path: path(decodeURIComponent(parsed.pathname)) };
    } catch {
      return 'unknown';
    }
  }
  if (/^[a-z]:[\\/]/iu.test(url)) return 'local';
  // `[user@]host`, or a bracketed `[user@]host:port` or IPv6 address, before the colon that starts the path.
  const bracketed = /^(?:[^@/[\]]*@)?\[(?:[^@/[\]]*@)?([^/[\]]+)\]:(.*)$/u.exec(url);
  if (bracketed !== null) {
    const inner = bracketed[1] ?? '';
    const host = inner.split(':').length === 2 ? inner.slice(0, inner.indexOf(':')) : `[${inner}]`;
    return host === '' ? 'unknown' : { host: host.toLowerCase(), path: path(bracketed[2] ?? '') };
  }
  const colon = url.indexOf(':');
  const slash = url.indexOf('/');
  if (colon === -1 || (slash !== -1 && slash < colon)) return 'local';
  const host = url.slice(url.lastIndexOf('@', colon) + 1, colon);
  return host === '' || /[[\]]/u.test(host) ? 'unknown' : { host: host.toLowerCase(), path: path(url.slice(colon + 1)) };
}

/** The host and project path of a remote URL, as {@link remoteAt} reads it, or none when it names no host. */
export function remoteOf(url: string): Remote | undefined {
  const at = remoteAt(url);
  return typeof at === 'string' ? undefined : at;
}
