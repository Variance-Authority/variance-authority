// compass: variance-authority.report.agent-surface
/** A question put to whoever sits at the terminal. */
import { createInterface } from 'node:readline/promises';

/** Asks at the terminal, or `undefined` where there is none. */
export function asker(): ((question: string) => Promise<string>) | undefined {
  return process.stdin.isTTY && process.stdout.isTTY ? atTerminal : undefined;
}

/** The reply as it was typed, empty where the question was ended without one. */
async function atTerminal(question: string): Promise<string> {
  const reader = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return await reader.question(question);
  } catch (error) {
    // Ctrl-C and Ctrl-D end the question without an answer.
    if (error instanceof Error && error.name === 'AbortError') return '';
    throw error;
  } finally {
    reader.close();
  }
}
