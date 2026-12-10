/**
 * Throwaway: what the conditions of a package test, and which of them the shipped guard reader names.
 *
 *   node spikes/story-values/census.mjs <checkout> <typescript module> <pass output.json>
 *
 * An atom is one operand of a condition once `!`, `&&`, `||` and parentheses are taken off: of an `if`, a ternary,
 * a loop, or the left of `&&`, `||` and `??`. Only files with a function some case entered are read.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const [root, module, output] = process.argv.slice(2);
const ts = createRequire(import.meta.url)(module);
const pass = JSON.parse(readFileSync(output, 'utf8'));
const S = ts.SyntaxKind;
const atoms = {};
const add = (kind) => { atoms[kind] = (atoms[kind] ?? 0) + 1; };
const bare = (n) => { while (ts.isParenthesizedExpression(n) || ts.isNonNullExpression(n) || ts.isAsExpression(n)) n = n.expression; return n; };
const constant = (n) => { n = bare(n); return ts.isLiteralExpression(n) || [S.NullKeyword, S.TrueKeyword, S.FalseKeyword].includes(n.kind) || (ts.isIdentifier(n) && n.text === 'undefined') || (ts.isPrefixUnaryExpression(n) && constant(n.operand)); };
const numeric = (n) => { n = bare(n); return ts.isNumericLiteral(n) || (ts.isPrefixUnaryExpression(n) && numeric(n.operand)); };
const compared = new Set([S.EqualsEqualsToken, S.EqualsEqualsEqualsToken, S.ExclamationEqualsToken, S.ExclamationEqualsEqualsToken, S.LessThanToken, S.LessThanEqualsToken, S.GreaterThanToken, S.GreaterThanEqualsToken]);
const ordered = new Set([S.LessThanToken, S.LessThanEqualsToken, S.GreaterThanToken, S.GreaterThanEqualsToken]);
const logical = new Set([S.AmpersandAmpersandToken, S.BarBarToken]);
const seen = new Set();
function atom(node) {
  const n = bare(node);
  if (ts.isPrefixUnaryExpression(n) && n.operator === S.ExclamationToken) return atom(n.operand);
  if (ts.isBinaryExpression(n) && logical.has(n.operatorToken.kind)) { atom(n.left); atom(n.right); return; }
  if (seen.has(n)) return;
  seen.add(n);
  if (ts.isBinaryExpression(n) && compared.has(n.operatorToken.kind)) {
    const fixed = constant(n.left) || constant(n.right);
    if (!fixed) return add(ordered.has(n.operatorToken.kind) ? 'relation, ordered' : 'relation, equality');
    return add(ordered.has(n.operatorToken.kind) ? 'ordered against a constant' : numeric(n.left) || numeric(n.right) ? 'equality with a number' : 'equality with another constant');
  }
  if (ts.isBinaryExpression(n)) return add('other operator (in, instanceof, …)');
  if (ts.isCallExpression(n)) return add('a call as a condition');
  if (ts.isIdentifier(n)) return add('a name as a condition');
  if (ts.isPropertyAccessExpression(n) || ts.isElementAccessExpression(n)) return add('a path as a condition');
  if (!constant(n)) add('other');
}
for (const file of new Set(pass.rows.map((row) => row.file))) {
  const source = ts.createSourceFile(file, readFileSync(join(root, file), 'utf8'), ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const visit = (n) => {
    if (ts.isIfStatement(n) || ts.isWhileStatement(n) || ts.isDoStatement(n)) atom(n.expression);
    if (ts.isConditionalExpression(n)) atom(n.condition);
    if (ts.isForStatement(n) && n.condition) atom(n.condition);
    if (ts.isBinaryExpression(n)) {
      if (logical.has(n.operatorToken.kind) || n.operatorToken.kind === S.QuestionQuestionToken) atom(n.left);
    }
    ts.forEachChild(n, visit);
  };
  visit(source);
}
const named = {};
let boundaries = 0;
let open = 0;
for (const row of pass.rows) for (const guard of row.guards ?? []) {
  const where = guard.returned != null ? 'a local a call returned into' : row.parameters.includes(guard.name) ? 'a parameter' : 'a path below a parameter';
  const key = `${where}: ${guard.subject === 'value' ? guard.test : `${guard.subject} ${guard.test}`}`;
  named[key] = (named[key] ?? 0) + 1;
  if (guard.operator !== undefined && /^-?\d/.test(guard.literal ?? '') ) {
    boundaries += 1;
    const param = row.params.find((one) => one.name === guard.name);
    if (param?.unhanded.some((one) => one.line === guard.line)) open += 1;
  }
}
const total = (o) => Object.values(o).reduce((a, b) => a + b, 0);
console.log(JSON.stringify({ functions: pass.functions, withNoNamedGuard: pass.rows.filter((r) => !r.guards?.length).length, atoms: total(atoms), byKind: atoms, named: total(named), namedByKind: named, numericBoundaries: boundaries, numericBoundariesWithAnUnhandedClass: open }, null, 1));
