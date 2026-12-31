import { messageOf } from './config-values.js';
import { OperatorError } from './exit.js';

/**
 * Run a read whose refusal is the operator's: whatever it throws, or rejects
 * with, is said as an {@link OperatorError}. One that already is keeps its kind.
 */
export function asOperator<T>(read: () => T): T {
  try {
    const answer = read();
    return answer instanceof Promise ? (answer.catch(refuse) as T) : answer;
  } catch (error) {
    return refuse(error);
  }
}

function refuse(error: unknown): never {
  if (error instanceof OperatorError) throw error;
  throw new OperatorError(messageOf(error), { cause: error });
}
