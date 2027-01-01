// Written from packages/sense/src/jsonc-blanked.ts by tools/tick-jsonc.check.ts. Do not edit.
// compass: variance-authority.reach
/** A string, matched first so that nothing inside one is taken for a comment or a comma, or a comment. One left open is no comment, so its slash is refused. */
const STRING_OR_COMMENT = /"(?:[^"\\]|\\.)*"?|(?:\/\/|#)[^\n]*|\/\*[^]*?\*\//gsu;
/** Two commas in a row are matched as one, and kept: the second is the error, and no trailing comma. */
const STRING_OR_TRAILING_COMMA = /"(?:[^"\\]|\\.)*"?|,\s*,|,(?=\s*[}\]])/gsu;
/**
 * A configuration text with its comments and trailing commas blanked, never cut,
 * so that a position in the answer is a position in the file.
 *
 * It imports nothing: the tick action runs with no package installed, so
 * `tools/tick-jsonc.check.ts` writes its copy from this file.
 */
export function blankedJsonc(text) {
    return text.replace(/^\uFEFF/u, '')
        .replace(STRING_OR_COMMENT, (one) => one.startsWith('"') ? one : one.replace(/[^\n]/g, ' '))
        .replace(STRING_OR_TRAILING_COMMA, (one) => one === ',' ? ' ' : one);
}
