// Written from packages/sense/src/jsonc-blanked.ts by tools/tick-jsonc.check.ts. Do not edit.
const STRING_OR_COMMENT = /"(?:[^"\\]|\\.)*"?|(?:\/\/|#)[^\n]*|\/\*[^]*?\*\//gsu;
const STRING_OR_TRAILING_COMMA = /"(?:[^"\\]|\\.)*"?|,\s*,|,(?=\s*[}\]])/gsu;
function blankedJsonc(text) {
  return text.replace(/^\uFEFF/u, "").replace(STRING_OR_COMMENT, (one) => one.startsWith('"') ? one : one.replace(/[^\n]/g, " ")).replace(STRING_OR_TRAILING_COMMA, (one) => one === "," ? " " : one);
}
export {
  blankedJsonc
};
