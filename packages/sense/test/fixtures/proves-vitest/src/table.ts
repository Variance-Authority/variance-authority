export function read(response: Record<string, unknown>): Record<string, unknown> {
  const made: Record<string, unknown> = {};
  for (const [key, from] of [
    ['data', 'body'],
    ['status', 'status'],
    ['statusCode', 'status'],
    ['statusText', 'text'],
    ['statusMessage', 'text'],
  ] as const) {
    Object.defineProperty(made, key, { get: () => response[from] });
  }
  return made;
}
