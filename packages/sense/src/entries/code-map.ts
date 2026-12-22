/**
 * `@variance-authority/sense/code-map` — the code map: packages, layers, roles and
 * file cycles.
 */

// compass: variance-authority.reach.relations

export {
  codeMapPage, codeRoles, declaredRoles, fileCycles, layersMoving, layersWithout, nearestDirectories, packageFolders,
  packageLayers, prepareCodeMap, shippedFiles, type CodeMapRead, type FileCyclesAsk, type LayersWithoutAsk,
  type PreparedCodeMap, type RolesAsk,
} from '../code-map.js';
export type {
  NativeOrientFileCycle as FileCycle, NativeOrientFileCycles as FileCycles,
} from '../native-orient-cycles.js';
export type {
  NativeOrientRole as CodeRole, NativeOrientRoles as CodeRoles, NativeOrientRoot as CodeRoot,
  NativeOrientRoute as CodeRoute,
} from '../native-orient-roles.js';
export type {
  NativeOrientCutCycle as CutCycle, NativeOrientCut as ImportCut, NativeOrientMoving as LayersMoving,
  NativeOrientWithout as LayersWithout,
} from '../native-orient-without.js';
export type {
  NativeOrientMapAnswer as CodeMapAnswer, NativeOrientMapMade as CodeMapMade, NativeOrientMapPage as CodeMapPage,
  NativeOrientMapPrepared as CodeMapPrepared, NativeOrientMapRow as CodeMapRow, NativeOrientMapShare as CodeMapShare,
  NativeDeclaredRoleCheck as DeclaredRoleCheck, NativeDeclaredRoleFinding as DeclaredRoleFinding,
  NativeOrientPackageLayer as PackageLayer, NativeOrientLayers as PackageLayers, NativeOrientShipped as ShippedFiles,
} from '../native-orient.js';
