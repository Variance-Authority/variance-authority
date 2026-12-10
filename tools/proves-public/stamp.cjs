// NODE_OPTIONS="--require stamp.cjs": adds the time to each line an attempt writes. The reader ignores the extra field.
const fs = require('node:fs');
const append = fs.appendFileSync;
fs.appendFileSync = (file, text, ...rest) => append(file, /variance-extreme-.*\.jsonl$/.test(String(file)) ? text.replace(/\}\n$/, `,"at":${Date.now()}}\n`) : text, ...rest);
// With TRACE_DIR, the text a shared run is served is kept too.
if (process.env.TRACE_DIR && process.env.VARIANCE_AUTHORITY_BREAKS && process.env.VARIANCE_JANUS_MANIFEST) {
  try { fs.copyFileSync(process.env.VARIANCE_JANUS_MANIFEST, `${process.env.TRACE_DIR}/served.json`); } catch {}
}
