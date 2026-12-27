// compass: variance-authority.report.agent-surface
import { digestString } from '@variance-authority/core/format';

/** The first `length` characters of the digest of `text`, in hexadecimal, without its version. */
export function shortDigest(text: string, length: number): string {
  return digestString(text).slice('v1:'.length).slice(0, length);
}
