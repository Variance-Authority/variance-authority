import layout from '../../record-layout.json' with { type: 'json' };

import type { BlockKind } from '../instrument/index.js';

/**
 * The record's layout as the native addon reads it: one file, `record-layout.json`,
 * that both the addon and this package read, so a version, a sentinel or a
 * section name is written once and the two sides cannot drift.
 */
export interface RecordLayout {
  readonly alignment: number;
  readonly packAbove: number;
  readonly run: number;
  readonly blobRun: number;
  readonly codecs: { readonly raw: number; readonly zstd: number };
  readonly levels: { readonly numbers: number; readonly text: number };
  readonly coverage: {
    /** The `version` a decoded `TestCoverage` carries, which the record's own format number does not. */
    readonly model: 3;
    readonly format: number;
    readonly unwatched: number;
    readonly unlaned: number;
    readonly unstarted: number;
    readonly unkeyed: number;
    readonly unphased: number;
    readonly uncased: number;
    readonly untimed: number;
    readonly noOwner: number;
    readonly noDuration: number;
    /** A module whose row names no git blob for its text. */
    readonly noBlob: number;
    /** A started program that no repository or package file names. */
    readonly noProgram: number;
    /** The line a region written on no lines holds at both ends: lines count from one. */
    readonly noLine: number;
    /** Every coverage section, in the order a record holds them. */
    readonly sections: readonly string[];
    /** The section the untimed layout lacks. */
    readonly duration: string;
    /** The section the unphased layout lacks: one word a phase, {@link phaseNames} a test. */
    readonly phases: string;
    /** The section the unstarted layout lacks: two words a test, the epoch millisecond its file started, low word first. */
    readonly start: string;
    /** The section the unlaned layout lacks: one word a test, the worker lane its file ran on. */
    readonly lane: string;
    /** The sections the unwatched layout lacks: a state a test, where its starts begin, and a caller and a program a start. */
    readonly started: { readonly watch: string; readonly offsets: string; readonly caller: string; readonly program: string };
    /** What is known of a test file's starts; a position is the byte `started.watch` holds, so the list is append-only. */
    readonly watches: readonly ('unwatched' | 'watched' | 'unwatchable')[];
    /** The section only the JVM agent's records hold in the untimed layout: no watch sits in a JVM. */
    readonly jvm: string;
    /** The section the unkeyed layout lacks: one word a module, the git blob name of its text. */
    readonly blob: string;
    /** The phases a runner spends on a test file, its cases last, in the order `phases` holds them. */
    readonly phaseNames: readonly ('prepare' | 'environment' | 'setup' | 'collect' | 'cases')[];
    /** The case parts, `[part, section]`, in the order a record holds them after the coverage. */
    readonly parts: readonly (readonly [string, string])[];
    /** A kind's position is the byte `blocks.kind` holds for it; the list is append-only. */
    readonly blockKinds: readonly BlockKind[];
    /**
     * The kinds of region each reading of an edit leaves running as they ran:
     * `none` changes nothing that runs, and `bodies` only what runs when a
     * function is called, so the module's own region runs as it did. A reading
     * absent here, `load` or none at all, spares nothing.
     */
    readonly spared: { readonly none: readonly BlockKind[]; readonly bodies: readonly BlockKind[] };
  };
  readonly sets: { readonly list: number; readonly bits: number; readonly runs: number; readonly narrow: number };
  readonly cases: {
    readonly format: number;
    readonly loadedSets: number;
    /** Distinct readings kept per case, newest first. */
    readonly readings: number;
    /** The most bytes of attempts-section text one case may take: a section that decodes past this times its cases is damage. */
    readonly attemptText: number;
    readonly duration: string;
    readonly limit: string;
    readonly lines: string;
    readonly linesOffsets: string;
    readonly times: string;
    readonly timesOffsets: string;
    readonly visits: string;
    readonly visitsOffsets: string;
    readonly endpoints: string;
    readonly endpointsOffsets: string;
  };
}

// The JSON's tuples read as arrays of strings, so the shape is stated rather than inferred.
export const LAYOUT = layout as unknown as RecordLayout;
