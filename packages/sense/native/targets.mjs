/**
 * Every target we publish a package for, by the Rust triple that builds it.
 *
 * `package` is the directory under `npm/`, and `tools/native-packages.check.ts`
 * holds it against the manifest's `optionalDependencies` and the loader's own
 * table. `artifact` is what `cargo` calls the `cdylib` on that platform.
 *
 * `glibc` is the oldest glibc the binary links against, and it is chosen to add
 * nothing to what an install already demands. Node 22 needs 2.28 and oxc needs
 * 2.14; a scanner built on the runner's own glibc needed 2.39, which is a
 * requirement nobody asked this package to have and one that fails as a
 * `dlopen` on Debian 12. 2.17 is the oldest glibc Rust's standard library
 * supports. The build links against it through `cargo zigbuild`, and
 * `scripts/verify-native-pack.mjs` refuses a binary that asks for more.
 */
export const TARGETS = {
  'aarch64-apple-darwin': { package: 'darwin-arm64', artifact: 'libsense_native.dylib' },
  'aarch64-unknown-linux-gnu': {
    package: 'linux-arm64-gnu',
    artifact: 'libsense_native.so',
    glibc: '2.17',
  },
  'x86_64-unknown-linux-gnu': {
    package: 'linux-x64-gnu',
    artifact: 'libsense_native.so',
    glibc: '2.17',
  },
  'x86_64-pc-windows-msvc': { package: 'win32-x64-msvc', artifact: 'sense_native.dll' },
};

/**
 * The target this host builds into, by its triple, or nothing where we publish
 * none. Its glibc floor applies only on a glibc host: a musl Linux matches the
 * gnu package by platform and architecture, and a floor build would not load there.
 */
export function hostTarget() {
  const found = Object.entries(TARGETS).find(([, { package: name }]) =>
    name.startsWith(`${process.platform}-${process.arch}`),
  );
  if (found === undefined) return undefined;
  const [triple, { glibc, ...rest }] = found;
  const onGlibc = process.platform === 'linux' && process.report.getReport().header.glibcVersionRuntime !== undefined;
  return { triple, ...rest, ...(onGlibc && glibc !== undefined ? { glibc } : {}) };
}

/**
 * The linker a glibc floor is reached with, by the versions CI and release
 * install: `.github/actions/zigbuild` reads them here, and a floored binary
 * names them in its stamp and its cache key, so a new linker builds anew.
 */
export const LINKER = { zig: '0.16.0', zigbuild: '0.24.1' };

/**
 * How a published binary is compiled over `Cargo.toml`'s release profile: one
 * codegen unit under fat LTO, the smallest and fastest binary this crate makes.
 * Every other optimised build keeps the manifest's profile, without link-time
 * optimisation. `build.mjs --published` and `scripts/tuned-cost.mjs` read it here.
 */
export const PUBLISHED = { CARGO_PROFILE_RELEASE_LTO: 'fat', CARGO_PROFILE_RELEASE_CODEGEN_UNITS: '1' };

/** What a binary linked at `glibc` was linked with, as one stamp and key segment. */
export function linkedAt(glibc) {
  return `glibc ${glibc} zig ${LINKER.zig} cargo-zigbuild ${LINKER.zigbuild}`;
}

/**
 * What a binary linked without a floor was linked against: this host. Two glibc
 * versions are two hosts, since a binary asks for the symbols of the one it met;
 * musl versions none of its symbols, and Node does not name it.
 */
export function linkedHere() {
  const on = `${process.platform}-${process.arch}`;
  if (process.platform !== 'linux') return on;
  const glibc = process.report.getReport().header.glibcVersionRuntime;
  return glibc === undefined ? `${on} musl` : `${on} glibc ${glibc}`;
}
