/**
 * The share of `open` each part of the kernel holds in a macOS `spindump`.
 *
 * A frame line is an indent, a `*` for a kernel frame, a sample count and a
 * name; a part is counted once per stack, so a frame nested in another of its
 * own part adds nothing, and the parts nest, so their shares do not add up.
 */

/** The parts of the kernel counted, each a frame name or a family of them. */
export const PARTS = [
  ['MAC policy check', /^mac_vnode_check_open$/u],
  ['Sandbox evaluation', /^sb_evaluate_internal$/u],
  ['  app-bundle match', /^match_sandcastle_unregistered_appbundle$/u],
  ['  home-directory match', /^sandcastle_match_any_home_directory$/u],
  ['Endpoint Security', /^es::EndpointSecurityEventManager::es_vnode_check_open\b/u],
  ['entitlement checks', /^(AppleMobileFileIntegrity::AMFIEntitlementGetBool|OSEntitlements::matchBool|ubc_cs_blob_get)\b/u],
  ['APFS', /^apfs_/u],
  ['parent directory walk', /^(vnode_getparent|vnode_getname)$/u],
  ['shared lock release', /^lck_rw_unlock_shared$/u],
];
export const UNNAMED = 'unnamed leaf frames';
export const RUNNING = 'running on a core';

/**
 * Of the samples inside `__open`, how many are inside each part, and how many
 * end on an unnamed frame or on a core.
 *
 * @param {AsyncIterable<string> | Iterable<string>} lines the dump, line by line
 * @returns {Promise<{ total: number, inside: Map<string, number> }>}
 */
export async function sharesOfOpen(lines) {
  const inside = new Map([...PARTS.map(([name]) => [name, 0]), [UNNAMED, 0], [RUNNING, 0]]);
  const add = (part, samples) => inside.set(part, inside.get(part) + samples);
  let total = 0;
  let open;
  let last;
  const stack = [];
  const leaf = () => {
    if (last === undefined) return;
    if (last.name.startsWith('???')) add(UNNAMED, last.samples);
    if (last.line.endsWith('(running)')) add(RUNNING, last.samples);
  };
  for await (const line of lines) {
    const frame = /^( *)(\*?)(\d+)\s+(.+?)(?: \+ \d+)? \(/u.exec(line);
    if (frame === null) continue;
    const [, indent, star, count, name] = frame;
    const samples = Number(count);
    const depth = indent.length + star.length;
    // The frame before this one was a leaf when this one is not below it.
    if (last !== undefined && depth <= last.depth) leaf();
    last = undefined;
    while (stack.length > 0 && stack.at(-1).depth >= depth) stack.pop();
    if (open !== undefined && depth <= open) open = undefined;
    const parts = PARTS.filter(([, pattern]) => pattern.test(name)).map(([part]) => part);
    if (open === undefined && name === '__open') {
      open = depth;
      total += samples;
    } else if (open !== undefined) {
      last = { depth, name, line: line.trimEnd(), samples };
      for (const part of parts) {
        if (!stack.some((above) => above.parts.includes(part))) add(part, samples);
      }
    }
    stack.push({ depth, parts });
  }
  // The dump can end on a leaf inside `open`.
  leaf();
  return { total, inside };
}
