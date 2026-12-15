// compass: variance-authority.reach.story
/** Which component instance a `handed` note is of, as the tap opens a component's own note: `handed #3.2 loading=false`. */

const RENDERED = /^handed #(\d+)\.(\d+) /u;

/** Instance 3, given its 2nd props. */
export interface Rendered {
  readonly instance: string;
  readonly render: number;
}

/** The instance and render a note opens with, or nothing for a call of no known instance. */
export function renderedOf(note: string): Rendered | undefined {
  const [, instance, render] = RENDERED.exec(note) ?? [];
  return instance === undefined ? undefined : { instance, render: Number(render) };
}

/** The note as a call of no known instance says it. */
export function unrendered(note: string): string {
  return note.replace(RENDERED, 'handed ');
}
