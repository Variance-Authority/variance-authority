// compass: variance-authority.reach.story
/**
 * How notes reach a realm's story tap: what its frameworks announce, what its
 * console prints, and what each test line changed on its page. See
 * [`story-tap.cts`](story-tap.cts), whose {@link Tap.note} each line becomes.
 */

import util = require('node:util');
import jestConsole = require('./jest-console.cjs');
import probeCuts = require('./probe-cuts.cjs');

// A bare name, so `watchPage`'s source calls what a page tape defines beside it.
const addedNodes = probeCuts.addedNodes;
import type storyTap = require('./story-tap.cjs');

type Tap = ReturnType<typeof storyTap.createTap>;

/** Where the realm's story listens for notes; `@variance-authority/event` and `eyes` mirror it. */
const NOTE = Symbol.for('variance-authority.story.note');

/** The console methods a case prints with; each line is a note, and still printed. */
const PRINTS = ['log', 'info', 'warn', 'error', 'debug'] as const;

type Channel = (text: string) => void;

/** The part of a DOM node a change line names. */
interface Seen {
  readonly nodeType: number;
  readonly nodeName: string;
  readonly nodeValue: string | null;
  readonly textContent?: string | null;
  readonly parentNode: Seen | null;
  getAttribute?(name: string): string | null;
  querySelectorAll?(selector: string): ArrayLike<Seen>;
}

/** The part of a DOM `MutationRecord` a page note reads. */
interface Change {
  readonly type: string;
  readonly target: Seen;
  readonly attributeName: string | null;
  readonly oldValue: string | null;
  readonly addedNodes: ArrayLike<Seen>;
  readonly removedNodes: ArrayLike<Seen>;
}

interface Observer {
  observe(target: object, options: object): void;
  takeRecords(): Change[];
}

type Realm = {
  [NOTE]?: Channel;
  console?: Console;
  document?: object;
  MutationObserver?: new (seen: (changes: Change[]) => void) => Observer;
};

/**
 * Watch the realm's document, once, and have `tap` write each change a test
 * line made to it as a `dom` line, then what the line changed when it ends, as
 * `page +N −M nodes, A attributes, T text`. A hook's line and a case's
 * settling close the watch until a test line opens. Self-contained: a page's
 * tape puts its source on the page.
 */
function watchPage(tap: Pick<Tap, 'note' | 'notePage' | 'drainWith'>, global: Realm): void {
  const { document, MutationObserver: Watch } = global;
  if (document === undefined || typeof Watch !== 'function') return;
  // Where a document keeps the one watch a story put on it.
  const PAGE = Symbol.for('variance-authority.story.page-watch');
  // Where a framework calls when it commits to the page, and where it names the component that owns a node.
  const COMMIT = Symbol.for('variance-authority.story.page-commit');
  const OWNER = Symbol.for('variance-authority.story.page-owner');
  // How many characters of a name or a value a change line keeps.
  const SHOWN = 80;
  // Fields whose text, value or choice is what a person typed or picked.
  const FIELDS = new Set(['input', 'option', 'select', 'textarea']);
  type Watching = {
    tap: Pick<Tap, 'note' | 'notePage'>;
    observer: Observer;
    observing: boolean;
    quiet: boolean;
    // The commits the open case has made so far.
    commits: number;
    // What the open test line has changed so far: nodes added and removed, attributes, text.
    counts: [number, number, number, number];
  };
  const page = document as { [PAGE]?: Watching };
  const shown = (text: string): string => {
    const line = text.replace(/\s+/g, ' ').trim();
    return JSON.stringify(line.length > SHOWN ? `${line.slice(0, SHOWN - 1)}…` : line);
  };
  const tagOf = (node: Seen): string => node.nodeName.toLowerCase();
  // A field, or a region a person edits: what it holds is theirs.
  const field = (node: Seen): boolean => {
    if (node.nodeType !== 1) return false;
    const editable = node.getAttribute?.('contenteditable');
    return FIELDS.has(tagOf(node)) || (editable != null && editable !== 'false');
  };
  // Whether a node sits in a field, read up from `parent` for a text node.
  const inField = (node: Seen, parent: Seen | null = node.parentNode): boolean => {
    for (let at = node.nodeType === 1 ? node : parent; at; at = at.parentNode) if (field(at)) return true;
    return false;
  };
  // The watch never walks a node's children. A list a node hands out (`childNodes`, `children`) is kept up to date on
  // every later insert in jsdom up to 26, and a sibling (`nextSibling`) costs its place among them in happy-dom: either
  // walk makes the page's own inserts cost more. It reads only what every page computes in one pass and keeps nothing
  // for: `textContent`, and `querySelectorAll`'s list, which no insert updates.
  const FIELD_TEXT = 'option, select, textarea, [contenteditable]';
  // Whether a field stands between `node` and `outer`, above it.
  const fieldBelow = (node: Seen, outer: Seen): boolean => {
    for (let at = node.parentNode; at && at !== outer; at = at.parentNode) if (field(at)) return true;
    return false;
  };
  // Where `held` stands in `whole` at or after `at`, if it stands there once and only once, overlaps counted.
  const onlyAt = (whole: string, held: string, at: number): number => {
    const from = whole.indexOf(held, at);
    return from >= 0 && whole.indexOf(held, from + 1) < 0 ? from : -1;
  };
  // The text inside a node, leaving out what a field inside it holds. `textContent` says where no field stands, so
  // each outermost field's text is cut where it stands once in it; a field whose text stands twice, or partly in
  // the text around it, could be either, and the node gets no text rather than a field's.
  // `fields` is false where the caller knows no field with text sits inside.
  const textOf = (node: Seen, fields = true): string => {
    if (node.nodeType === 3) return node.nodeValue ?? '';
    if (field(node)) return '';
    const whole = node.textContent ?? '';
    if (!fields) return whole;
    let text = '';
    let at = 0;
    for (const inner of Array.from(node.querySelectorAll?.(FIELD_TEXT) ?? [])) {
      const held = field(inner) && !fieldBelow(inner, node) ? inner.textContent ?? '' : '';
      if (!held) continue;
      const from = onlyAt(whole, held, at);
      if (from < 0) return '';
      text += whole.slice(at, from);
      at = from + held.length;
    }
    return text + whole.slice(at);
  };
  // How many characters of a text are not white space.
  const said = (text: string | null | undefined): number => {
    let count = 0;
    for (const letter of text ?? '') if (letter.trim()) count += 1;
    return count;
  };
  const nameOf = (node: Seen, fields = true): string | undefined => {
    const given = node.getAttribute?.('aria-label') ?? node.getAttribute?.('alt') ?? node.getAttribute?.('title');
    if (given) return given;
    if (inField(node)) return undefined;
    const text = textOf(node, fields).trim();
    return text ? text : undefined;
  };
  // The node as a line names it: its tag, id, type, role and, where asked, its name.
  // A text node is read under `parent`, the node a change put it in or took it from: one taken away has none of its own.
  const described = (node: Seen, named = true, parent: Seen | null = node.parentNode, fields = true): string | undefined => {
    if (node.nodeType === 3) {
      const text = node.nodeValue?.trim();
      return text && !inField(node, parent) ? `text ${shown(text)}` : undefined;
    }
    if (node.nodeType !== 1) return undefined;
    const tag = tagOf(node);
    const id = node.getAttribute?.('id');
    const type = tag === 'input' ? node.getAttribute?.('type') : null;
    const role = node.getAttribute?.('role');
    const name = named ? nameOf(node, fields) : undefined;
    return [tag, id && `id=${shown(id)}`, type && `type=${shown(type)}`, role && `role=${shown(role)}`, name && shown(name)]
      .filter(Boolean)
      .join(' ');
  };
  // Whether a search could name the node: a role, an id or a label it says, or a text of its own outside a field.
  const findable = (node: Seen, ownText: boolean): boolean =>
    Boolean(node.getAttribute?.('role') || node.getAttribute?.('id') || node.getAttribute?.('aria-label')) ||
    (ownText && !inField(node));
  const owner = (node: Seen): string => {
    const naming = (global as { [OWNER]?: unknown })[OWNER];
    const name = typeof naming === 'function' ? (naming as (node: Seen) => unknown)(node) : undefined;
    return typeof name === 'string' ? ` in ${name}` : '';
  };
  // Write what `changes` did, in the order they came, under `commit` where one made them:
  // `+`, `−`, `@attribute old→new` or `text old→new`, then the node as the page states it,
  // never a role its tag implies, nor what a field holds.
  const write = (watching: Watching, changes: readonly Change[], commit?: number): void => {
    if (watching.quiet) return;
    const counts = watching.counts;
    // A line, or an attribute or text to be told once, from what it was to what it is.
    const told: (string | [node: Seen, key: string])[] = [];
    // Each node is told once per sign, so a node moved is taken away and put back, and one put in and taken out is both.
    const seen = { '+': new Set<Seen>(), '−': new Set<Seen>() };
    const was = new Map<Seen, Map<string, string | null>>();
    const tell = (sign: '+' | '−', node: Seen, parent: Seen): void => {
      const of = seen[sign];
      if (of.has(node)) return;
      of.add(node);
      // One query says whether any field with text sits in what was told, so each name under it need not ask again.
      const fields = node.nodeType === 1 && (field(node) || (node.querySelectorAll?.(FIELD_TEXT).length ?? 0) > 0);
      const it = described(node, true, parent, fields);
      if (it !== undefined) told.push(`dom ${sign} ${it}${owner(node)}`);
      const inners = Array.from(node.querySelectorAll?.('*') ?? []);
      // A node's own text says something where its text says more than its elements' texts together do.
      const below = new Map<Seen, number>();
      const says = inners.map((inner) => said(inner.textContent));
      inners.forEach((inner, at) => {
        if (inner.parentNode) below.set(inner.parentNode, (below.get(inner.parentNode) ?? 0) + says[at]!);
      });
      for (const [at, inner] of inners.entries()) {
        if (of.has(inner) || !findable(inner, says[at]! > (below.get(inner) ?? 0))) continue;
        of.add(inner);
        told.push(`dom ${sign} ${described(inner, true, inner.parentNode, fields)!}${owner(inner)}`);
      }
    };
    // An attribute's or a text's change adds no node, so all of `changes` is counted at once.
    counts[0] += addedNodes(changes);
    for (const change of changes) {
      if (change.type === 'attributes' || change.type === 'characterData') {
        counts[change.type === 'attributes' ? 2 : 3] += 1;
        const key = change.type === 'attributes' ? change.attributeName ?? '' : '';
        const of = was.get(change.target) ?? was.set(change.target, new Map()).get(change.target)!;
        if (!of.has(key)) {
          of.set(key, change.oldValue);
          told.push([change.target, key]);
        }
        continue;
      }
      counts[1] += change.removedNodes.length;
      for (const node of Array.from(change.removedNodes)) tell('−', node, change.target);
      for (const node of Array.from(change.addedNodes)) tell('+', node, change.target);
    }
    const at = commit === undefined ? '' : ` at commit ${commit}`;
    for (const line of told) {
      if (typeof line === 'string') {
        watching.tap.notePage(`${line}${at}`);
        continue;
      }
      const [node, key] = line;
      const old = was.get(node)!.get(key)!;
      if (key === '') {
        // Text inside a field is what a person typed; its change is counted, never written.
        // A text set back to what it was, or held by no element, is counted alone too.
        const parent = node.parentNode;
        const where = parent === null ? undefined : described(parent, false);
        if (where === undefined || old === node.nodeValue || inField(node)) continue;
        watching.tap.notePage(`dom text ${where} ${shown(old ?? '')}→${shown(node.nodeValue ?? '')}${owner(parent!)}${at}`);
        continue;
      }
      const now = node.getAttribute?.(key) ?? null;
      if (old === now) continue;
      const value = (text: string | null): string => (text === null ? 'absent' : shown(text));
      // A field's value is what a person typed, so only that it changed is written.
      const held = key === 'value' && field(node);
      const change = held ? '' : ` ${value(old)}→${value(now)}`;
      watching.tap.notePage(`dom @${key} ${described(node)!}${change}${owner(node)}${at}`);
    }
  };
  let watch = page[PAGE];
  if (watch === undefined) {
    const made: Partial<Watching> & Omit<Watching, 'observer'> = { tap, observing: false, quiet: true, commits: 0, counts: [0, 0, 0, 0] };
    made.observer = new Watch((changes) => write(made as Watching, changes));
    watch = made as Watching;
    Object.defineProperty(page, PAGE, { value: watch });
  } else watch.tap = tap;
  const held = watch;
  // A commit's changes are written as it lands, so each sits under the commit that made it.
  (global as { [COMMIT]?: () => void })[COMMIT] = (): void => {
    if (!held.observing || held.quiet) return;
    held.commits += 1;
    write(held, held.observer.takeRecords(), held.commits);
  };
  tap.drainWith((opens) => {
    if (held.observing) write(held, held.observer.takeRecords());
    const [added, removed, attributes, text] = held.counts;
    if (added + removed + attributes + text > 0) {
      held.tap.note(`page +${added} −${removed} nodes, ${attributes} ${attributes === 1 ? 'attribute' : 'attributes'}, ${text} text`);
    }
    held.counts = [0, 0, 0, 0];
    held.quiet = !opens;
    if (!opens) held.commits = 0;
    // Observed from the first test line on, which a runner whose lines run
    // outside the page opens at its drain: what came before is no line's.
    if (opens && !held.observing) {
      const options = { subtree: true, childList: true, attributes: true, attributeOldValue: true, characterData: true, characterDataOldValue: true };
      held.observer.observe(document, options);
      held.observing = true;
    }
  });
}

/**
 * Have `scope`'s announcements, attention, console lines and page changes put
 * on `tap`, and its frameworks name the objects `tap` is handed.
 *
 * The channel is replaced on every call, so a realm that makes a second
 * collector notes onto the tap it uses now. The console is wrapped once: the
 * wrapper looks the channel up when a line is printed, never when it is made.
 */
function listen(tap: Pick<Tap, 'note' | 'notePage' | 'nameIn' | 'drainWith'>, scope: object): void {
  const global = scope as Realm;
  global[NOTE] = (text: string): void => tap.note(String(text));
  tap.nameIn(scope);
  watchPage(tap, global);
  const printer = global.console as (Console & { [NOTE]?: true }) | undefined;
  if (printer === undefined || printer[NOTE] === true) return;
  Object.defineProperty(printer, NOTE, { value: true });
  const written = (method: string, text: string): void => {
    const channel = global[NOTE];
    if (typeof channel === 'function' && (PRINTS as readonly string[]).includes(method)) channel(`console.${method} ${text}`);
  };
  if (jestConsole.noteWrites(printer, written)) return;
  for (const method of PRINTS) {
    const original = printer[method] as ((...values: unknown[]) => void) | undefined;
    if (typeof original !== 'function') continue;
    printer[method] = function (this: unknown, ...values: unknown[]): void {
      const channel = global[NOTE];
      if (typeof channel === 'function') {
        try {
          channel(`console.${method} ${util.format(...values)}`);
        } catch {
          // A value whose inspection throws is still printed below.
        }
      }
      original.apply(this, values);
    };
  }
}

export = { listen, watchPage };
