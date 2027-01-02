import type { PackedSnapshot, SemanticSnapshot } from '@variance-authority/core/format';
import type { RecordedSides, Tool } from './tool.js';

// compass: variance-authority.report.agent-surface

/**
 * What both sides of a subject recorded, read from the files beside its report.
 *
 * The host's half of {@link Tool.records}, in one place because every host that
 * answers from a report asks the same tools. Only what the run left is read: a
 * baseline store is never opened, so an answer asked after an accept still
 * compares what the run compared. A file that is gone, or that keeps no
 * snapshot this build reads, is named in `unread` rather than left out as
 * though the run had kept none. So is a path `opens` refuses: a host whose
 * report somebody else wrote says which of the paths it names may be opened.
 *
 * `undefined` where the tool reads no record, or the host knows no directory.
 */
export async function recordedFor<Subject>(
  tool: Pick<Tool<Subject>, 'records'> | undefined,
  subject: Subject,
  input: Readonly<Record<string, unknown>>,
  directory: string | undefined,
  opens: (path: string) => boolean = () => true,
): Promise<RecordedSides | undefined> {
  if (directory === undefined) return undefined;
  const asked = tool?.records?.(subject, input);
  if (asked === undefined) return undefined;

  const [{ readFile }, { resolve }, { unpackSnapshot }] = await Promise.all([
    import('node:fs/promises'),
    import('node:path'),
    import('@variance-authority/observe'),
  ]);
  const read = async (path: string | undefined): Promise<SemanticSnapshot | undefined> => {
    if (path === undefined || !opens(path)) return undefined;
    try {
      const sidecar = JSON.parse(await readFile(resolve(directory, path), 'utf8')) as { readonly snapshot?: PackedSnapshot } | null;
      return unpackSnapshot(sidecar?.snapshot);
    } catch {
      return undefined;
    }
  };
  const [before, after] = await Promise.all([read(asked.before), read(asked.after)]);
  const unread = {
    ...(asked.before !== undefined && before === undefined ? { before: asked.before } : {}),
    ...(asked.after !== undefined && after === undefined ? { after: asked.after } : {}),
  };
  return { ...(before === undefined ? {} : { before }), ...(after === undefined ? {} : { after }), unread };
}
