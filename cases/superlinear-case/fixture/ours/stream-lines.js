// The form oh-my-openagent's `scanForCwd` took before its fix, in our words: read a file in 8 KiB chunks, up to a cap,
// and look for the first line that names its field. Every read re-splits all the text since the last newline.
export const CHUNK = 8 * 1024;
const CAP = 1024 * 1024;

export async function firstField(file, field) {
  const decoder = new TextDecoder();
  let remaining = '';
  for (let read = 0; read < CAP; ) {
    const next = await file.read(CHUNK);
    if (next === null) break;
    read += next.byteLength;
    remaining += decoder.decode(next, { stream: true });
    const lines = remaining.split('\n');
    remaining = lines.pop() ?? '';
    for (const line of lines) {
      const value = line.trim().startsWith('{') ? JSON.parse(line)[field] : undefined;
      if (value !== undefined) return value;
    }
  }
  return undefined;
}

// A file of `chunks` reads of spaces before one record and its newline.
export function padded(chunks, record) {
  const pad = new Uint8Array(CHUNK).fill(32);
  const tail = new TextEncoder().encode(`${JSON.stringify(record)}\n`);
  let served = 0;
  return {
    async read() {
      served += 1;
      return served <= chunks ? pad : served === chunks + 1 ? tail : null;
    },
  };
}
