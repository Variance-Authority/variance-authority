// Throwaway: wraps every function of a source text so a run records its calls, with what each was handed and how it ended.
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { parseSync } = require('oxc-parser');
const MagicString = require('magic-string').default ?? require('magic-string');

const isFunction = (n) => n.type === 'FunctionDeclaration' || n.type === 'FunctionExpression' || n.type === 'ArrowFunctionExpression';
const keyName = (k) => (k?.type === 'Identifier' || k?.type === 'PrivateIdentifier' ? k.name : k?.type === 'Literal' ? String(k.value) : '');

function bindings(p, out) {
  if (!p) return;
  if (p.type === 'Identifier') { if (p.name !== 'this') out.push(p.name); }
  else if (p.type === 'AssignmentPattern') bindings(p.left, out);
  else if (p.type === 'RestElement') bindings(p.argument, out);
  else if (p.type === 'TSParameterProperty') bindings(p.parameter, out);
  else if (p.type === 'ArrayPattern') p.elements.forEach((e) => bindings(e, out));
  else if (p.type === 'ObjectPattern') p.properties.forEach((e) => bindings(e.type === 'RestElement' ? e : e.value, out));
}

/** `plant`: the ordinal of a function whose first returned expression is changed. `calls`: whether calls are recorded. */
export function transform(source, file, { calls = true, plant } = {}) {
  const { program, errors } = parseSync(file, source);
  if (errors.some((e) => e.severity === 'Error')) return undefined;
  const hash = createHash('sha1').update(file).update('\0').update(source).digest('hex').slice(0, 12);
  const starts = [0];
  for (let i = 0; i < source.length; i += 1) if (source[i] === '\n') starts.push(i + 1);
  const lineOf = (at) => { let lo = 0, hi = starts.length - 1; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (starts[mid] <= at) lo = mid; else hi = mid - 1; } return lo + 1; };
  const s = new MagicString(source);
  const functions = [];

  const visit = (node, parent, path, owner) => {
    if (!node || typeof node.type !== 'string') return;
    if (isFunction(node) && node.body) {
      const name = node.id?.name
        ?? (parent.type === 'VariableDeclarator' ? keyName(parent.id)
          : parent.type === 'MethodDefinition' || parent.type === 'Property' || parent.type === 'PropertyDefinition' ? `${parent.kind === 'get' || parent.kind === 'set' ? `${parent.kind} ` : ''}${keyName(parent.key)}`
          : parent.type === 'AssignmentExpression' ? (parent.left.type === 'MemberExpression' ? keyName(parent.left.property) : keyName(parent.left)) : '');
      const derived = parent.type === 'MethodDefinition' && parent.kind === 'constructor' && path.at(-1)?.startsWith('class+ ');
      const fn = { k: functions.length, name, path: path.join('/'), start: lineOf(node.start), end: lineOf(node.end), returns: 0, skipped: derived };
      functions.push(fn);
      const own = { fn, node, returns: [], suspends: [], resumes: [], forAwait: false };
      const inside = [...path, name];
      node.params.forEach((p) => visit(p, node, inside, undefined));
      if (node.type === 'ArrowFunctionExpression' && node.body.type !== 'BlockStatement') own.returns.push([node.body, true]);
      visit(node.body, node, inside, own);
      fn.returns = own.returns.length;
      fn.skipped ||= own.forAwait;
      wrap(own);
      return;
    }
    if (owner) {
      if (node.type === 'ReturnStatement' && node.argument) owner.returns.push([node.argument, false]);
      if (node.type === 'AwaitExpression' || node.type === 'YieldExpression') owner.suspends.push(node);
      if (node.type === 'ForOfStatement' && node.await) owner.forAwait = true;
      if (node.type === 'TryStatement') { if (node.handler) owner.resumes.push(node.handler.body); if (node.finalizer) owner.resumes.push(node.finalizer); }
    }
    const isClass = node.type === 'ClassDeclaration' || node.type === 'ClassExpression';
    const inner = isClass ? [...path, `class${node.superClass ? '+' : ''} ${node.id?.name ?? (parent?.type === 'VariableDeclarator' ? keyName(parent.id) : '')}`] : path;
    for (const key of Object.keys(node)) {
      if (key === 'type' || key === 'start' || key === 'end' || key === 'typeAnnotation' || key === 'returnType' || key === 'typeParameters') continue;
      const child = node[key];
      if (Array.isArray(child)) child.forEach((c) => c && visit(c, node, inner, isClass ? undefined : owner));
      else if (child && typeof child === 'object') visit(child, node, inner, isClass ? undefined : owner);
    }
  };

  // Text inserted at one offset: an inner insertion is made first and must stay inside an outer one.
  const around = (node, before, after) => { s.prependLeft(node.start, before); s.appendRight(node.end, after); };
  const wrap = ({ fn, node, returns, suspends, resumes }) => {
    const planted = plant === fn.k && returns.length > 0;
    const on = calls && !fn.skipped;
    if (planted) around(returns[0][0], '__P((', '))');
    if (!on) return;
    for (const it of suspends) {
      if (it.argument) around(it.argument, '__T.s($v,(', '))');
      around(it, '__T.w($v,(', '))');
    }
    for (const block of resumes) s.appendRight(block.start + 1, '__T.c($v);');
    const names = [];
    node.params.forEach((p) => bindings(p, names));
    const open = `const $v=__T.i("${hash}",${fn.k},[${names.join(',')}]);try{`;
    const close = '}catch($e){throw __T.x($v,$e)}finally{__T.o($v)}';
    for (const [it, expression] of returns) {
      if (expression) around(it, `{${open}return __T.r($v,(`, `))${close}}`);
      else around(it, '__T.r($v,(', '))');
    }
    if (node.body.type === 'BlockStatement') {
      const directive = node.body.body.filter((b) => b.directive !== undefined && b.directive !== null).at(-1);
      s.appendLeft(directive ? directive.end : node.body.start + 1, `;${open}`);
      s.prependRight(node.body.end - 1, close);
    }
  };
  visit(program, undefined, [], undefined);
  return { code: s.toString(), map: s.generateMap({ hires: true, source: file, includeContent: true }), hash, functions };
}
