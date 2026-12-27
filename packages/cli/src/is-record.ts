// compass: variance-authority.report

/** Whether a parsed value is an object with named members, which a list is not. */
export const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
