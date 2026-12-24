import type { ReactNode } from "react";
import { Box, Drawing, GREEN, IVORY, ORANGE, QUIET, WARM, Words } from "./parts";
import { SAVED_FIGURES } from "./saved-lab/figures";

const PARENTS = [
  { name: "body", y: 8 },
  { name: "dialog", y: 58 },
  { name: "form", y: 108 },
];
const BUTTONS = [51, 117, 183, 249];

interface ClimbState {
  readonly colour: string;
  readonly asked: string;
  readonly total: string;
  readonly label: string;
}

/** The visibility walk before focus-lock's fix: every button climbs to the top on its own. */
export const EACH_CLIMBS: ClimbState = {
  colour: ORANGE,
  asked: "asked 4 times",
  total: "4 buttons × (itself + 3 parents) = 16 calls",
  label: "Four buttons under form, dialog and body; each button climbs to the top, so every parent is asked four times, 16 calls in all",
};

/** After the fix: each answer is kept during one operation. */
export const ANSWERS_KEPT: ClimbState = {
  colour: GREEN,
  asked: "asked once",
  total: "4 buttons + 3 parents = 7 calls",
  label: "Four buttons under form, dialog and body; each parent is asked once, 7 calls in all",
};

/** Four buttons under one form, and how often each parent is asked. */
export function Climb({ state }: { readonly state: ClimbState }) {
  const { colour, asked, total, label } = state;
  return (
    <Drawing height={232} label={label}>
      <line x1={150} y1={36} x2={150} y2={58} stroke={WARM} strokeWidth={1.5} />
      <line x1={150} y1={86} x2={150} y2={108} stroke={WARM} strokeWidth={1.5} />
      {BUTTONS.map((x) => (
        <g key={x}>
          <line x1={150} y1={136} x2={x} y2={170} stroke={colour} strokeWidth={1.5} />
          <Box x={x - 28} y={170} width={56} height={28} />
          <Words x={x} y={189} anchor="middle" fill={IVORY}>button</Words>
        </g>
      ))}
      {PARENTS.map(({ name, y }) => (
        <g key={name}>
          <Box x={110} y={y} width={80} height={28} stroke={colour} />
          <Words x={150} y={y + 19} anchor="middle" fill={IVORY}>{name}</Words>
          <Words x={204} y={y + 19} fill={colour}>{asked}</Words>
        </g>
      ))}
      <Words x={2} y={226} fill={colour}>{total}</Words>
    </Drawing>
  );
}

const PROFILES = ["a small page", "a big page"];

/** A profile is shares of the time, and the shares can stay the same as the page grows. */
export function Profiles() {
  return (
    <Drawing height={150} label="Two profiles, of a small page and of a big one: drawn with the same large share for getComputedStyle in both">
      <Words x={2} y={16} fill={IVORY} size={13}>a profile: each function's share</Words>
      {PROFILES.map((name, row) => {
        const y = 34 + row * 48;
        return (
          <g key={name}>
            <Words x={2} y={y + 20}>{name}</Words>
            <rect x={104} y={y} width={196} height={30} rx={3} fill={ORANGE} />
            <rect x={300} y={y} width={96} height={30} rx={3} fill="none" stroke={WARM} strokeWidth={1.5} />
            <Words x={112} y={y + 20} fill="#181b1d">getComputedStyle</Words>
            <Words x={348} y={y + 20} anchor="middle">the rest</Words>
          </g>
        );
      })}
      <Words x={398} y={144} anchor="end" fill={QUIET}>the same picture, only bigger</Words>
    </Drawing>
  );
}

const STEPS = Array.from({ length: 21 }, (_, at) => at / 20);
const atX = (size: number) => 30 + size * 270;
const atY = (work: number) => 190 - work * 160;
const line = (work: (size: number) => number) => STEPS.map((size) => `${atX(size)},${atY(work(size))}`).join(" ");

/** Waste is a steeper straight line; growth bends, and passes it. */
export function Shapes() {
  return (
    <Drawing height={220} label="Work against size: a straight line, a steeper straight line for waste, and a curve for growth that starts below the waste and ends far above it">
      <line x1={30} y1={191} x2={308} y2={191} stroke={WARM} strokeWidth={1.5} />
      <line x1={30} y1={191} x2={30} y2={24} stroke={WARM} strokeWidth={1.5} />
      <polyline points={line((size) => 0.35 * size)} fill="none" stroke={IVORY} strokeWidth={2} />
      <polyline points={line((size) => 0.7 * size)} fill="none" stroke={IVORY} strokeWidth={2} strokeDasharray="5 4" />
      <polyline points={line((size) => size * size)} fill="none" stroke={ORANGE} strokeWidth={2.5} />
      <Words x={310} y={34} fill={ORANGE}>growth</Words>
      <Words x={310} y={82} fill={IVORY}>waste</Words>
      <Words x={310} y={138} fill={IVORY}>straight</Words>
      <Words x={36} y={20}>work</Words>
      <Words x={308} y={210} anchor="end">size</Words>
    </Drawing>
  );
}

const SIZES = [1000, 2000, 4000, 8000];
const SLOW_MS = [13, 48, 187, 773];
const FAST_MS = [4, 8, 17, 36];
const sizeX = (products: number) => 46 + (products / 8000) * 250;
const msY = (ms: number) => 190 - (ms / 780) * 150;
const timeline = (ms: number[]) => ms.map((value, at) => `${sizeX(SIZES[at]!)},${msY(value)}`).join(" ");

/** The related-products loop's time against the number of products, before and after its fix. */
export function Growth() {
  const straight = SIZES.map((products) => (SLOW_MS[0]! * products) / 1000);
  return (
    <Drawing height={226} label={`Time to find related products against the number of products. Before the fix: ${SLOW_MS.join(", ")} ms. After: ${FAST_MS.join(", ")} ms. A straight line from the first point: ${straight.join(", ")} ms.`}>
      <Words x={2} y={16} fill={IVORY}>related products: time by number of products</Words>
      <line x1={46} y1={191} x2={300} y2={191} stroke={WARM} strokeWidth={1.5} />
      <line x1={46} y1={191} x2={46} y2={34} stroke={WARM} strokeWidth={1.5} />
      <Words x={40} y={44} anchor="end">750 ms</Words>
      <Words x={40} y={194} anchor="end">0</Words>
      <polyline points={timeline(straight)} fill="none" stroke={GREEN} strokeWidth={2} strokeDasharray="5 4" />
      <polyline points={timeline(FAST_MS)} fill="none" stroke={IVORY} strokeWidth={2.5} />
      <polyline points={timeline(SLOW_MS)} fill="none" stroke={ORANGE} strokeWidth={2.5} />
      {SIZES.map((products, at) => (
        <g key={products}>
          <circle cx={sizeX(products)} cy={msY(SLOW_MS[at]!)} r={3.5} fill={ORANGE} />
          <circle cx={sizeX(products)} cy={msY(FAST_MS[at]!)} r={3} fill={IVORY} />
          <Words x={sizeX(products)} y={208} anchor="middle">{`${products / 1000}k`}</Words>
        </g>
      ))}
      <Words x={306} y={msY(773) + 4} fill={ORANGE}>before</Words>
      <Words x={306} y={172} fill={GREEN}>straight</Words>
      <Words x={306} y={193} fill={IVORY}>after</Words>
      <Words x={300} y={224} anchor="end">products</Words>
    </Drawing>
  );
}

function Panel({ children, caption }: { readonly children: ReactNode; readonly caption: string }) {
  return (
    <figure className="doc-figure doc-figure-panel">
      {children}
      <figcaption>{caption}</figcaption>
    </figure>
  );
}

/** Each post's figures inside the text, keyed by its slug and then by the name its `<!-- figure: name -->` comment gives. */
export const BLOG_FIGURES: Readonly<Record<string, Readonly<Record<string, ReactNode>>>> = {
  "the-corner-says-saved": SAVED_FIGURES,
  "slower-than-it-grows": {
    climb: (
      <Panel caption="Four buttons in one form. Each climbs to the top on its own, so every parent is asked four times. More buttons ask each parent more often, and a deeper page has more parents to ask.">
        <Climb state={EACH_CLIMBS} />
      </Panel>
    ),
    profiles: (
      <Panel caption="A drawing, not a measurement. A profile shows each function's share of the time. On a bigger page the shares can stay the same, so the growth is in neither picture.">
        <Profiles />
      </Panel>
    ),
    shapes: (
      <Panel caption="A drawing, not a measurement. Waste is a steeper straight line, drawn dashed: everything costs the same factor more. Growth bends: small cases may even be cheaper, but past some size it costs more than any straight line.">
        <Shapes />
      </Panel>
    ),
    growth: (
      <Panel caption="Finding related products in made-up shops of 1,000 to 8,000 products, before and after the fix. Before, each doubling of the products cost almost four times the time, and the line bends up to 773 ms. The dashed line is what a straight line, twice per doubling, would be. After the fix the time grows that way, from 4 to 36 ms.">
        <Growth />
      </Panel>
    ),
    kept: (
      <Panel caption="The same form after the fix. Each answer is kept during one operation, so every parent is asked once, however many buttons sit under it.">
        <Climb state={ANSWERS_KEPT} />
      </Panel>
    ),
  },
};
