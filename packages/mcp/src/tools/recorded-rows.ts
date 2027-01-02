import { namedComponents } from '@variance-authority/core/attribute';
import { matchTrees } from '@variance-authority/core/compare';
import type { SemanticNode, SemanticSnapshot } from '@variance-authority/core/format';
import type { ObservationRecord } from '@variance-authority/report';
import { nextPage, OFFSET_SCHEMA, pageAt, paged, pageOf } from './limit.js';
import { spellingOf } from './spelling.js';
import type { RecordedSides, Tool, ToolInvocation } from './tool.js';

// compass: variance-authority.report.agent-surface

/**
 * Both records of a subject as rows: one per element, each side's value as it
 * was kept.
 *
 * Elements are paired by the matching the comparison uses, so one that kept its
 * identity while a sibling arrived before it is one row. Fields are walked by
 * their keys rather than listed here, so what a snapshot gains is printed the
 * day it is recorded. Nothing is ranked, and no row says why a value differs.
 */

const SHOWN = 10;

interface Row {
  readonly kind: 'snapshot' | 'element';
  readonly before?: Fields;
  readonly after?: Fields;
  /** What `element` is matched against, from both sides. */
  readonly names: ReadonlySet<string>;
}

type Fields = Readonly<Record<string, unknown>>;
type Side = 'before' | 'after';

/** The properties `variance_describe` takes for its rows, beside `subject`. */
export const ROW_INPUTS = {
  element: {
    type: 'string',
    description:
      'Print what both sides recorded of the elements with this component, tag, role, accessible name, alias, text, attribute value or path, matched exactly.',
  },
  limit: { type: 'integer', minimum: 1, description: 'Recorded rows to print. Without `element`, every element is a row.' },
  offset: OFFSET_SCHEMA,
} as const;

/**
 * The end of a subject's answer: how much was recorded, or the rows asked for.
 * Only a `changed` subject has both records, so any other has neither line.
 */
export function recordedRows<Subject>(
  tool: Tool<Subject>,
  { subject, verdict }: Pick<ObservationRecord, 'subject' | 'verdict'>,
  input: Readonly<Record<string, unknown>>,
  invocation: ToolInvocation<Subject> | undefined,
): readonly string[] {
  const spell = spellingOf(invocation);
  const element = input['element'];
  const named = element !== undefined;
  const asked = named || input['limit'] !== undefined || input['offset'] !== undefined;
  if (verdict !== 'changed') {
    if (!asked) return [];
    throw new Error(`\`${subject}\` is \`${verdict}\`, and a run leaves the records of both sides only for a \`changed\` subject`);
  }
  const records = invocation?.records;
  if (records === undefined) {
    if (!asked) return [];
    throw new Error('the records beside this report were not read here, so no recorded element can be printed');
  }
  if (named && (typeof element !== 'string' || element === '')) {
    throw new Error(`\`${spell.input('element')}\` must be a non-empty string`);
  }

  const counted = `RECORDED: ${count(records, 'before')}; ${count(records, 'after')}.`;
  if (records.before === undefined && records.after === undefined) return ['', counted];

  if (!asked) {
    return [
      '',
      counted,
      `  \`${spell.input('element')}\` prints both sides of one element, by component, tag, role, name, text, attribute value or path.`,
      `  Every row, a page at a time: ${spell.question(tool, { subject, limit: SHOWN })}.`,
    ];
  }

  const all = rowsOf(records);
  const rows = named ? all.filter((row) => row.names.has(element as string)) : all;
  if (rows.length === 0) {
    return [
      '',
      counted,
      `No recorded element matches \`${String(element)}\` on either side. It is matched exactly, against component, tag, role, name, alias, text, attribute value and path.`,
    ];
  }
  const page = pageOf(input, SHOWN, spell);
  return [
    '',
    counted,
    ...pageAt(page, rows.length, spell),
    ...paged(rows, page).flatMap((row) => ['', ...printed(row, records)]),
    ...nextPage(page, rows.length, spell, (offset) => spell.question(tool, { ...input, offset })),
  ];
}

function count(records: RecordedSides, side: Side): string {
  const root = records[side]?.root;
  if (root === undefined) {
    const path = records.unread?.[side];
    return `${side} not recorded: ${path === undefined ? 'the report names no record' : `\`${path}\` is missing or holds no snapshot this version reads`}`;
  }
  const elements = walked(root).length;
  return `${elements} ${elements === 1 ? 'element' : 'elements'} ${side}`;
}

const walked = (node: SemanticNode): readonly SemanticNode[] => [node, ...node.children.flatMap(walked)];

/** The snapshot's own fields, the candidate's elements in document order, then those only the baseline held. */
function rowsOf({ before, after }: RecordedSides): readonly Row[] {
  const was = new Map<SemanticNode, SemanticNode>();
  if (before !== undefined && after !== undefined) {
    for (const [from, to] of matchTrees(before.root, after.root).pairs) was.set(to, from);
  }
  const paired = new Set(was.values());
  const beside = { before: besides(before), after: besides(after) };
  const row = (from: SemanticNode | undefined, to: SemanticNode | undefined): Row => ({
    kind: 'element',
    names: new Set([...namesOf(from), ...namesOf(to)]),
    ...(from === undefined ? {} : { before: fieldsOf(from, beside.before) }),
    ...(to === undefined ? {} : { after: fieldsOf(to, beside.after) }),
  });
  return [
    {
      kind: 'snapshot',
      names: new Set(),
      ...(before === undefined ? {} : { before: ownFields(before, beside.before) }),
      ...(after === undefined ? {} : { after: ownFields(after, beside.after) }),
    },
    ...(after === undefined ? [] : walked(after.root).map((to) => row(was.get(to), to))),
    ...(before === undefined ? [] : walked(before.root).filter((from) => !paired.has(from)).map((from) => row(from, undefined))),
  ];
}

/** The lists a snapshot keeps beside its tree, by the path of the element each entry is about. */
type Beside = ReadonlyMap<string, Fields>;

function besides(snapshot: SemanticSnapshot | undefined): Beside {
  const at = new Map<string, Record<string, unknown>>();
  const add = (path: string, key: string, entry: unknown): void => {
    const fields = at.get(path) ?? {};
    const held = fields[key];
    fields[key] = held === undefined ? entry : Array.isArray(held) ? [...held, entry] : [held, entry];
    at.set(path, fields);
  };
  for (const { path, property, ...entry } of snapshot?.styleProvenance ?? []) add(path, `styleProvenance.${property}`, entry);
  for (const { path, ...entry } of snapshot?.ignoreSites ?? []) add(path, 'ignoreSites', entry);
  return at;
}

function fieldsOf({ children: _, ...node }: SemanticNode, beside: Beside): Fields {
  return { ...flattened(node), ...beside.get(node.path) };
}

/** What a snapshot holds outside its elements, and every entry whose path is no element of it. */
function ownFields(snapshot: SemanticSnapshot, beside: Beside): Fields {
  const { root, styleProvenance: _styles, ignoreSites: _sites, ...own } = snapshot;
  const held = new Set(walked(root).map((node) => node.path));
  return {
    ...flattened(own),
    ...Object.fromEntries(
      [...beside].filter(([path]) => !held.has(path)).flatMap(([path, fields]) =>
        Object.entries(fields).map(([key, entry]) => [`${key} at ${path}`, entry]),
      ),
    ),
  };
}

/** Each field, one level into an object: `style` with a `color` is `style.color`, and an empty one stays itself. */
function flattened(fields: object): Fields {
  return Object.fromEntries(
    Object.entries(fields).flatMap(([key, value]: [string, unknown]): [string, unknown][] => {
      if (value === null || typeof value !== 'object' || Array.isArray(value)) return [[key, value]];
      const inner = Object.entries(value);
      return inner.length === 0 ? [[key, value]] : inner.map(([name, held]) => [`${key}.${name}`, held]);
    }),
  );
}

function namesOf(node: SemanticNode | undefined): readonly string[] {
  if (node === undefined) return [];
  return [node.path, node.tag, node.role, node.name, node.alias, node.text, ...Object.values(namedComponents(node)), ...Object.values(node.attributes)]
    .filter((name): name is string => typeof name === 'string');
}

function printed(row: Row, records: RecordedSides): readonly string[] {
  const keys = [...new Set([...Object.keys(row.before ?? {}), ...Object.keys(row.after ?? {})])];
  const element = row.kind === 'element';
  const where = (side: Side): string =>
    `${side} ${records[side] === undefined ? 'not recorded' : row[side] === undefined ? 'none' : element ? String(row[side]['path']) : 'recorded'}`;
  return [
    `${row.kind}: ${where('before')}, ${where('after')}`,
    ...keys.filter((key) => !(element && key === 'path')).map((key) => `  ${key}: ${values(row, key)}`),
  ];
}

/** One value where both sides agree, each side's where they do not, and the one side's where it is alone. */
function values({ before, after }: Row, key: string): string {
  const said = (side: Side, fields: Fields): string => `${side} ${key in fields ? JSON.stringify(fields[key]) : 'none'}`;
  if (before === undefined) return said('after', after!);
  if (after === undefined) return said('before', before);
  const was = JSON.stringify(before[key]);
  return key in before && key in after && was === JSON.stringify(after[key])
    ? was
    : `${said('before', before)}, ${said('after', after)}`;
}
