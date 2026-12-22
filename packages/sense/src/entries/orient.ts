/**
 * `@variance-authority/sense/orient` — what surrounds a file: its packages,
 * dependencies, declarations and recorded cases.
 */

// compass: variance-authority.reach.relations

export type {
  NativeCasesEntered as CasesEntered, NativeExternalOrientation as ExternalOrientation,
  NativeOrientFlow as OrientFlow, NativeOrientFlows as OrientFlows, NativeOrientPackage as OrientPackage,
  NativeOrientShare as OrientShare, NativeOrientation as Orientation,
} from '../native-orient.js';
export {
  dependenciesAround, orientAround, packagesAround, recordedCases, type AskedLine, type FileDeclaration,
  type FileDeclarations, type LineHeld, type LineHolder, type OrientLimits, type PackagesAround, type RecordedCases,
} from '../orient.js';
