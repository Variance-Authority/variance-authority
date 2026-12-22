// compass: variance-authority.reach.relations

import { tsconfigUse, TypescriptError, type TsconfigUse } from '@variance-authority/sense/typescript';

/**
 * The repository's TypeScript settings and which requests can use them.
 * Doctor counts the configs that can govern its working directory separately.
 * The inventory can omit a base reached through a package's exports.
 */

export type TypescriptFinding = TsconfigUse | { readonly refused: string };

export async function typescriptFinding(root: string): Promise<TypescriptFinding> {
  try {
    return await tsconfigUse(root);
  } catch (error) {
    if (error instanceof TypescriptError) return { refused: error.message };
    throw error;
  }
}

export function formatTypescript(finding: TypescriptFinding): readonly string[] {
  if ('refused' in finding) return ['typescript: REFUSED', `  ${finding.refused}`];
  const lines = [`typescript: tsconfig ${headline(finding.declared)}`];
  if (finding.configs === undefined) {
    return [...lines, '  git gave no listing here, so no config was read'];
  }
  const { under, configs, conditioned, mapped, based } = finding;
  const governing = new Set(finding.governing ?? configs);
  const conditions = new Set(conditioned);
  const paths = new Set(mapped);
  const bases = new Set(based);
  const asks = (file: string): readonly string[] =>
    [conditions.has(file) ? 'customConditions' : '', paths.has(file) ? 'paths' : '', bases.has(file) ? 'baseUrl' : ''].filter(Boolean);
  const counted = (files: readonly string[]): string => {
    const [adding, mapping, basing] = [conditions, paths, bases].map((set) => files.filter((file) => set.has(file)).length);
    return `${adding} ${adding === 1 ? 'adds' : 'add'} conditions, ${mapping} ${mapping === 1 ? 'maps' : 'map'} paths, ` +
      `${basing} ${basing === 1 ? 'sets' : 'set'} baseUrl`;
  };
  lines.push(`  ${configs.length} tsconfig ${configs.length === 1 ? 'file' : 'files'} in the repository; ${counted(configs)}`);
  if (under !== '') lines.push(`  ${governing.size} of them can govern ${under}; ${counted([...governing])}`);
  // Show the configs that can govern this directory first.
  const asking = [...configs.filter((file) => governing.has(file)), ...configs.filter((file) => !governing.has(file))]
    .filter((file) => asks(file).length > 0);
  lines.push(
    ...asking.slice(0, LISTED).map((file) => `  ${file}: ${asks(file).join(', ')}`),
    ...(asking.length > LISTED ? [`  and ${asking.length - LISTED} more`] : []),
  );
  if (finding.declared === false) {
    if (asking.length > 0) lines.push('  no scan reads them for paths, baseUrl or conditions, so an import that reaches its target only through one is not resolved');
  } else if (finding.declared === undefined || finding.declared === 'auto') {
    lines.push(
      '  Runtime imports follow files and package manifests. A package miss can use customConditions, then a matching paths entry from the root tsconfig.json or its bases.',
      '  Type imports use the project that owns the importing file. Name a project in typescript.tsconfig to give its mappings priority for runtime imports.',
    );
  } else {
    lines.push('  Runtime and type imports use the named project and its references.');
  }
  if (finding.declared !== false && asking.length > 0 && asking.every((file) => !governing.has(file))) {
    lines.push(`  none that can govern ${under} asks; \`false\` reaches the whole repository, so it would stop the ${asking.length} that do as well`);
  }
  return lines;
}

/** The configs named one per line; a monorepo has thousands, and the count says the rest. */
const LISTED = 10;

function headline(declared: TsconfigUse['declared']): string {
  if (declared === undefined) return 'auto, the default';
  return declared === false ? 'off' : declared;
}
