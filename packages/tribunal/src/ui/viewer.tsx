import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactElement } from 'react';
import type { SubjectView } from '../review.js';
import type { ReviewClient } from './client.js';
import { hasDifference, useBuildPair, useMask, type ReadSide } from './difference.js';
import { Raster, share, union, type Size } from './plate.js';
import { Measured, RegionOverlay } from './regions.js';
import { number } from './text.js';

/**
 * Looking at the change: the stage, the modes, and the zoom that makes any of it
 * mean anything.
 *
 * Apart from [`review.tsx`](./review.tsx) because the two answer different
 * questions and are read in that order. The docket decides *what is worth looking
 * at* and is the part of this surface that refuses the category's habit;
 * everything here is the looking itself, and is reached only once that question
 * has been answered.
 *
 * Three positions this file exists to hold:
 *
 * **Every layer is drawn at one scale.** The plate has a width and each raster
 * fills it, so the baseline and the candidate are always the same magnification.
 * A wipe between two images at different scales is not a comparison; it is two
 * pictures with a line between them, and it reads as a change everywhere the line
 * happens to be.
 *
 * **Fit-to-width is a starting position, not the only one.** A route capture is
 * 1280 pixels wide and arrives in a pane about half that, so a two-pixel shift is
 * drawn at one pixel — under the resampler, which is to say not drawn. The whole
 * reason the sheet refuses smoothing is so that a reviewer can go to 1:1 and see
 * two pixels; without a zoom that refusal protects nothing.
 *
 * **A reviewer is taken to the finding.** The run measured where the differences
 * are. On nine thousand pixels of route, asking somebody to scroll until they
 * notice one is asking them to redo the measurement by eye — so the regions are
 * a list you step through, and the stage scrolls to each.
 */

export type ViewerMode = 'regions' | 'wipe' | 'blend' | 'blink' | 'side-by-side' | 'difference';

/** `'fit'` scales the plate to the pane; a number is that multiple of 1:1. */
type Zoom = 'fit' | 1 | 2 | 4;

const ZOOMS: readonly Zoom[] = ['fit', 1, 2, 4];

/**
 * What each mode is called on the button.
 *
 * The union members are identifiers and two of them read as identifiers. A
 * reviewer is not debugging this surface; nothing on it should ask them to
 * translate.
 */
const LABELS: Readonly<Record<ViewerMode, string>> = {
  regions: 'regions',
  wipe: 'wipe',
  blend: 'blend',
  blink: 'blink',
  'side-by-side': 'side by side',
  difference: 'difference',
};

/** Long enough to read either state, short enough that the eye holds both. */
const BLINK_MS = 700;

/** One picture of a pair, and what the page calls it. */
export interface ViewedSide {
  readonly name: string;
  readonly alt: string;
  readonly src: string;
  readonly size?: Size | undefined;
  /** Told the size once the picture has loaded, for one whose size is not recorded. */
  readonly onSize?: ((size: Size) => void) | undefined;
}

/** A build's own pair, with what its run measured. */
export function Viewer({
  client,
  build,
  subject,
  sourced,
}: {
  readonly client: ReviewClient;
  readonly build: string;
  readonly subject: SubjectView;
  /** Whether the run resolved any source file — see {@link RegionTable}. */
  readonly sourced?: boolean | undefined;
}): ReactElement {
  const available = useMemo(() => modesFor(subject), [subject]);
  const name = subject.subject;
  const { read, stored } = useBuildPair(client, build, subject);
  const url = (kind: 'before' | 'after'): string => client.imageUrl(build, name, kind);
  return (
    <PairViewer
      available={available}
      before={
        subject.has.before
          ? { name: 'baseline', alt: `${name} baseline`, src: url('before'), size: subject.baseline }
          : undefined
      }
      after={{
        name: 'this build',
        alt: `${name} candidate`,
        // `modesFor` offers no mode that draws a candidate the build did not keep.
        src: subject.has.after ? url('after') : '',
        size: subject.size,
      }}
      read={read}
      mask={stored}
      measured={subject}
      sourced={sourced}
    />
  );
}

/**
 * Any two pictures, in the modes the caller says they allow. `available` and
 * `read` are stable for as long as the pair is the same. Without `measured`,
 * no run compared the two: there are no regions and no magnitude, and the
 * caller gives each picture's size.
 */
export function PairViewer({
  available,
  before,
  after,
  read,
  mask,
  measured,
  sourced,
}: {
  readonly available: readonly ViewerMode[];
  readonly before: ViewedSide | undefined;
  readonly after: ViewedSide;
  readonly read: ReadSide;
  /** A mask that is already stored. Computed from `read` without one. */
  readonly mask?: string | undefined;
  readonly measured?: SubjectView | undefined;
  readonly sourced?: boolean | undefined;
}): ReactElement {
  const regions = measured?.regions ?? [];
  const [mode, setMode] = useState<ViewerMode>(available[0] ?? 'regions');
  const [seam, setSeam] = useState(50);
  const [blend, setBlend] = useState(50);
  const [zoom, setZoom] = useState<Zoom>('fit');
  const [focus, setFocus] = useState<number | null>(null);
  const [flip, setFlip] = useState(true);
  const [pull, setPull] = useState(0);
  const [still] = useState(calm);
  const stage = useRef<HTMLDivElement>(null);
  // Computed rather than fetched, unless this build kept one: see
  // [`difference.ts`](./difference.js) for why a mask is the one image worth
  // making twice. In its place the page says it is being made, or why it failed.
  const difference = useMask(read, mask, mode === 'difference' && available.includes('difference'));

  /**
   * The frame both readings are drawn in.
   *
   * The union of the two captures, which is what the comparison itself measured
   * in — it pads to the union box, so the regions are already in these
   * coordinates. Drawing each image at its own share of this box is the whole
   * point: a baseline stretched to the candidate's width is a width change
   * resampled into a hairline, and a width change is one of the largest things
   * that can happen to a page.
   */
  const size = after.size;
  const was = measured === undefined ? before?.size : measured.baseline;
  const box = union(size, was);

  // The alternation, driven here rather than by a keyframe: the stylesheet is
  // pasted into somebody else's page and is held to hiding nothing, and a reader
  // who never chose this mode should not have an animation running in it.
  useEffect(() => {
    if (mode !== 'blink' || still) return;
    const timer = setInterval(() => setFlip((was) => !was), BLINK_MS);
    return () => clearInterval(timer);
  }, [mode, still]);

  // What survives the move to another subject and what does not. Mode and
  // magnification are the reviewer's; a region number belongs to the picture it
  // was counted in, and a mode this subject cannot make would render a frame with
  // no image behind it.
  useEffect(() => {
    setFocus(null);
    setPull(0);
    setMode((was) => (available.includes(was) ? was : (available[0] ?? 'regions')));
    stage.current?.scrollTo({ left: 0, top: 0 });
  }, [available]);

  useEffect(() => {
    if (pull === 0 || focus === null) return;
    const region = regions[focus];
    const pane = stage.current;
    if (region === undefined || pane === null) return;
    const at = zoom === 'fit' ? 1 : zoom;
    pane.scrollTo({
      left: Math.max(0, (region.x + region.width / 2) * at - pane.clientWidth / 2),
      top: Math.max(0, (region.y + region.height / 2) * at - pane.clientHeight / 2),
      behavior: still ? 'auto' : 'smooth',
    });
    // Deliberately keyed on the count alone: two jumps to the same region are two
    // requests, and the zoom this reads is already the one the plate was drawn at.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pull]);

  // Every hook is above this line, and has to be: without a `key` forcing a
  // remount, moving from a subject with images to one without would otherwise
  // change how many hooks this component calls.
  if (available.length === 0) {
    return <p className="va-note">This run kept no images for this subject.</p>;
  }

  /**
   * Centre a region in the pane.
   *
   * At fit the plate is smaller than the capture and there is nothing to scroll
   * to, so this raises the zoom first — the request is *show me this*, and
   * showing it at a third of size is answering a different question.
   *
   * The scroll itself is deferred to the effect below rather than done here.
   * Raising the zoom changes the plate's height, and a scroll issued against the
   * old height is clamped to it: from fit to 1:1 the plate shrinks by whatever the
   * pane was scaling it, and the pane lands short of the region by that factor.
   */
  const jump = (index: number): void => {
    if (regions[index] === undefined || box === undefined) return;
    setFocus(index);
    if (zoom === 'fit') setZoom(1);
    setPull((count) => count + 1);
  };

  const zoomable = box !== undefined;
  /**
   * Fit is a ceiling rather than a stretch. A 390-wide capture in a 700-wide pane
   * has nothing to gain from being drawn at 700: the run refuses smoothing, so the
   * only thing an upscale adds is blocks the render never had. Below its own width
   * the plate shrinks to the pane; at or above it, it stops.
   *
   * The ratio is declared rather than left to the images, because the images are
   * taken out of flow the moment there are two of them at different sizes — and a
   * plate with no height is a plate the region boxes have nothing to sit on.
   */
  const plate: CSSProperties =
    box === undefined
      ? {}
      : {
          aspectRatio: `${String(box.width)} / ${String(box.height)}`,
          ...(zoom === 'fit'
            ? { maxWidth: `${String(box.width)}px` }
            : { width: `${String(box.width * zoom)}px` }),
        };
  /**
   * What stands in for a mask the page has not got. The regions are rings on the
   * mask's pixels, so with no mask the plate holds neither: rings over nothing
   * read as a finding, and over a sentence they cover it. The plate itself stays,
   * at the size it is drawn at in every other mode, so a reviewer who zoomed and
   * scrolled to a region and then asked for the mask is still at that region
   * when it arrives.
   */
  const waiting =
    mode !== 'difference' || difference?.state === 'ready'
      ? undefined
      : difference?.state === 'failed'
        ? `This page could not compute the difference mask: ${difference.why}`
        : 'Working out the difference…';
  const boxes =
    mode === 'side-by-side' || measured === undefined ? null : (
      <RegionOverlay subject={measured} box={box} focus={focus} onFocus={setFocus} />
    );

  return (
    <div
      className="va-viewer"
      aria-busy={difference?.state === 'loading' ? true : undefined}
    >
      <div className="va-viewer-bar">
        <div className="va-viewer-controls">
          <p className="va-modes">
            {available.map((option) => (
              <button
                key={option}
                type="button"
                className={option === mode ? 'va-mode va-current' : 'va-mode'}
                aria-pressed={option === mode}
                onClick={() => setMode(option)}
              >
                {LABELS[option]}
              </button>
            ))}
          </p>
          {zoomable ? (
            <p className="va-zooms">
              {ZOOMS.map((option) => (
                <button
                  key={String(option)}
                  type="button"
                  className={option === zoom ? 'va-mode va-current' : 'va-mode'}
                  aria-pressed={option === zoom}
                  onClick={() => setZoom(option)}
                >
                  {option === 'fit' ? 'fit' : `${String(option)}×`}
                </button>
              ))}
            </p>
          ) : null}
        </div>
        <div className="va-viewer-readout">
          <p className="va-showing">{showing(mode, { seam, blend, flip }, before?.name ?? '', after.name)}</p>
          {size === undefined || measured === undefined ? null : (
            <p className="va-measure" title="the picture’s own pixels, which 1× draws one for one">
              {number(size.width)} × {number(size.height)}
              {was === undefined || (was.width === size.width && was.height === size.height) ? (
                ''
              ) : (
                <span className="va-resized">
                  {' '}
                  · was {number(was.width)} × {number(was.height)}
                </span>
              )}
            </p>
          )}
          {regions.length > 0 ? (
            <p className="va-steps">
              <button type="button" onClick={() => jump(step(focus, regions.length, -1))}>
                ‹
              </button>
              <span className="va-num">
                {focus === null ? '—' : String(focus + 1)} / {String(regions.length)}
              </span>
              <button type="button" onClick={() => jump(step(focus, regions.length, 1))}>
                ›
              </button>
            </p>
          ) : null}
        </div>
      </div>

      {waiting === undefined ? null : <p className="va-note">{waiting}</p>}
      {mode === 'side-by-side' ? (
        <div className="va-side-by-side">
          {before === undefined ? null : (
            <figure>
              <figcaption>{before.name}</figcaption>
              <Raster src={before.src} alt={before.alt} onSize={before.onSize} />
            </figure>
          )}
          <figure>
            <figcaption>{after.name}</figcaption>
            <Raster src={after.src} alt={after.alt} size={size} onSize={after.onSize} />
          </figure>
        </div>
      ) : (
        <div className="va-loupe" ref={stage}>
          <div className={box === undefined ? 'va-plate' : 'va-plate va-boxed'} style={plate}>
            {mode === 'wipe' ? (
              <input
                type="range"
                className="va-seam"
                min={0}
                max={100}
                value={seam}
                aria-label={`wipe between ${before?.name ?? ''} and ${after.name}`}
                onChange={(event) => setSeam(Number(event.target.value))}
              />
            ) : null}
            {mode === 'difference' ? (
              // Already in the union's coordinates: the mask is what the
              // comparison drew, on the box it padded both captures to.
              difference?.state === 'ready' ? (
                <Raster src={difference.value} alt={`${measured?.subject ?? `${before?.name ?? ''} and ${after.name}`} difference mask`} />
              ) : null
            ) : (
              <>
                {before === undefined ? null : (
                  <Raster className="va-under" src={before.src} alt={before.alt} style={share(was, box)} />
                )}
                <Raster
                  src={after.src}
                  alt={after.alt}
                  size={size}
                  style={{ ...share(size, box), ...over(mode, { seam, blend, flip }) }}
                />
              </>
            )}
            {waiting === undefined ? boxes : null}
            {mode === 'wipe' ? (
              <span className="va-seam-line" aria-hidden="true" style={{ left: `${String(seam)}%` }} />
            ) : null}
          </div>
        </div>
      )}

      {mode === 'blink' && still ? (
        <p className="va-note">
          This display asked for reduced motion, so the two readings do not alternate on their
          own.{' '}
          <button type="button" className="va-mode" onClick={() => setFlip((was) => !was)}>
            show {flip ? before?.name : after.name}
          </button>
        </p>
      ) : null}

      {mode === 'blend' ? (
        <input
          type="range"
          className="va-blend"
          min={0}
          max={100}
          value={blend}
          aria-label={`fade between ${before?.name ?? ''} and ${after.name}`}
          onChange={(event) => setBlend(Number(event.target.value))}
        />
      ) : null}

      {measured === undefined ? null : (
        <Measured subject={measured} sourced={sourced} focus={focus} onFocus={setFocus} onJump={jump} />
      )}
    </div>
  );
}

/**
 * How the candidate is revealed, given the mode.
 *
 * One layer and one declaration, rather than a wrapper that clips: a clip path
 * moves the seam without changing the box, so the candidate keeps its own height
 * whatever the baseline underneath rendered to — which is frequently the change.
 */
function over(
  mode: ViewerMode,
  at: { readonly seam: number; readonly blend: number; readonly flip: boolean },
): CSSProperties {
  if (mode === 'wipe') return { clipPath: `inset(0 0 0 ${String(at.seam)}%)` };
  if (mode === 'blend') return { opacity: at.blend / 100 };
  if (mode === 'blink') return { opacity: at.flip ? 1 : 0 };
  return {};
}

/**
 * Whether this display has asked for less movement.
 *
 * Read once, at mount, so a render is consistent with itself; `matchMedia` is
 * absent in a static render, where there is no interval and no scroll to suppress
 * and the answer is therefore no. What it governs is not decoration — blink *is*
 * the alternation — so the mode is not withdrawn, it is handed over to the
 * reviewer to step.
 */
function calm(): boolean {
  return globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
}

/** Which reading is on screen, said in the bar where a reviewer is looking. */
function showing(
  mode: ViewerMode,
  at: { readonly seam: number; readonly blend: number; readonly flip: boolean },
  before: string,
  after: string,
): string {
  if (mode === 'wipe') return `${before} ◀ ${String(Math.round(at.seam))}% ▶ ${after}`;
  if (mode === 'blend') return `${String(Math.round(at.blend))}% ${after}`;
  if (mode === 'blink') return at.flip ? after : before;
  if (mode === 'difference') return 'difference mask';
  return mode === 'side-by-side' ? `${before} and ${after}` : after;
}

/** The next region to visit, wrapping, from nothing at either end. */
function step(focus: number | null, total: number, by: 1 | -1): number {
  if (focus === null) return by === 1 ? 0 : total - 1;
  return (focus + by + total) % total;
}

/**
 * Which comparisons this build can actually offer.
 *
 * Derived from what the run kept rather than offered unconditionally: a mode
 * whose image does not exist renders a broken frame, and a broken frame in a
 * review surface reads as a subject that renders to nothing.
 */
export function modesFor(subject: SubjectView): readonly ViewerMode[] {
  const modes: ViewerMode[] = [];
  if (subject.has.after && subject.size !== undefined && subject.regions.length > 0) {
    modes.push('regions');
  }
  if (subject.has.before && subject.has.after) {
    modes.push('wipe', 'blend', 'blink', 'side-by-side');
  }
  if (hasDifference(subject)) modes.push('difference');
  if (modes.length === 0 && subject.has.after) modes.push('regions');
  return modes;
}
