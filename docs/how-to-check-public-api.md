# Compare a package’s public API before release

Before releasing a TypeScript package, compare the entrypoints and exported
names its manifest makes public with an earlier reading. `@variance-authority/package`
reads that surface from manifests and the files their entrypoints resolve to;
`@variance-authority/core` compares the two readings.

## Save a baseline

Run these steps from the target package root. Install the two packages as
development dependencies in each checkout where you run a script, and save
the relevant script in that checkout:

```bash
npm install --save-dev @variance-authority/package @variance-authority/core
```

Before running either script, [check how the entrypoints resolve](../packages/package/README.md#requirements).
An entrypoint that resolves directly to `src/index.ts` needs no build. If
`readSurface` reads generated declarations such as `dist/index.d.ts` from
disk, rebuild them in each checkout before reading that revision. The
reader does not run a build. Stale declarations can hide a removed export.

Record the revision you want to compare against. If the edit already exists,
use a checkout of that baseline revision, then carry the resulting
`surface.json` to the edited checkout. Save this code as `save-surface.mjs`:

```js
import { writeFileSync } from 'node:fs';
import { readSurface } from '@variance-authority/package';

writeFileSync('surface.json', JSON.stringify(readSurface('.'), null, 2));
```

Run the script in the package root. It writes the baseline to `surface.json`.

```bash
node save-surface.mjs
```

Open `surface.json` and confirm that it lists the intended package, subpath
and export under `names`. If one is missing, check the package's manifest and
[how entrypoints resolve](../packages/package/README.md#requirements) before
comparing. Keep the file with the revision you want to compare against.

## Compare the current source

In the edited package checkout, place the saved `surface.json` in the package
root and save this code as `compare-surface.mjs`. It reads both surfaces and
passes them through `shapeValue` with the same `dialect`. `compareValues`
returns the changes.

```js
import { readFileSync } from 'node:fs';
import { readSurface } from '@variance-authority/package';
import { compareValues } from '@variance-authority/core/compare';
import { shapeValue } from '@variance-authority/core/format';

const dialect = 'package-surface';
const recorded = shapeValue(
  JSON.parse(readFileSync('surface.json', 'utf8')),
  { dialect },
);
const now = shapeValue(readSurface('.'), { dialect });

for (const delta of compareValues(recorded, now)) {
  console.log(delta.change, delta.pointer, delta.fingerprint);
}
```

Run the comparison from the edited package root:

```bash
node compare-surface.mjs
```

If `VERSION` was removed from the `@acme/parser` surface, the comparison
prints:

```text
removed /@acme~1parser/names/./VERSION v1:bdf8b18d9307dc210452b623887ac5a3
```

Treat that removal as breaking. If a supported consumer still imports
`VERSION`, restore the export. If you intend to remove the supported API, update
its consumers and ship the removal as a breaking release. The comparison
reports the change but does not decide whether it is acceptable.

This reads manifest-declared entrypoints and their exported names. It reads
source when the entrypoint resolves or maps to it, and can read a built
declaration when it does not. It does not run tests, build or publish the package, and it does not
guarantee runtime behavior. It records each name's kind, not its signature, so
a signature change under an unchanged name is outside this comparison.

See the package README’s [comparison example](../packages/package/README.md#compare-two-readings)
for the full reading format and the API’s limits.
