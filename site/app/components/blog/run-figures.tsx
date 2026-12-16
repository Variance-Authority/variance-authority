import { Box, Cells, Drawing, IVORY, ORANGE, QUIET, WARM, Words } from "./parts";

const PLANS = [0, 1, 2];

function Page({ x, shift, title }: { x: number; shift: number; title: string }) {
  return (
    <>
      <Words x={x} y={16} fill={IVORY} size={13}>{title}</Words>
      <Box x={x} y={28} width={170} height={126 + shift} />
      {shift > 0 && <rect x={x + 8} y={36} width={154} height={shift - 8} rx={3} fill={IVORY} />}
      {PLANS.map((plan) => {
        const y = 38 + shift + plan * 38;
        const edited = shift > 0 && plan === 1;
        return (
          <g key={plan}>
            <rect x={x + 10} y={y + 8} width={58} height={10} rx={2} fill={WARM} />
            <rect
              x={x + 112}
              y={y + 2}
              width={48}
              height={22}
              rx={4}
              fill={edited ? ORANGE : "none"}
              stroke={edited ? ORANGE : WARM}
              strokeWidth={1.5}
            />
          </g>
        );
      })}
    </>
  );
}

/** The screenshots, with the two edits a person sees. */
export function Shift() {
  return (
    <Drawing height={212} label="Before: three plans. After: a notice above them, every plan lower, and the second button orange">
      <Page x={2} shift={0} title="before" />
      <Page x={228} shift={30} title="after" />
      <path d="M 180 46 L 220 76 M 180 84 L 220 114 M 180 122 L 220 152" stroke={QUIET} strokeWidth={1.5} strokeDasharray="4 4" />
      <Words x={200} y={206} anchor="middle">the dashed lines join rows that moved</Words>
    </Drawing>
  );
}

const UNITS = [
  { x: 2, y: 2, width: 396, height: 268, unit: "project", who: "Nx" },
  { x: 16, y: 42, width: 368, height: 216, unit: "a package's task", who: "Turborepo" },
  { x: 30, y: 82, width: 340, height: 164, unit: "test file, by source file", who: "CircleCI" },
  { x: 44, y: 122, width: 312, height: 112, unit: "test file, by region of code", who: "variance" },
];

/** One edit, inside the unit each tool calls affected. */
export function Affected() {
  return (
    <Drawing height={272} label="One edited line inside four nested units: a project, a package's task, a source file, and a region of code">
      {UNITS.map(({ x, y, width, height, unit, who }) => (
        <g key={unit}>
          <Box x={x} y={y} width={width} height={height} />
          <Words x={x + 12} y={y + 24} fill={IVORY}>{unit}</Words>
          <Words x={x + width - 12} y={y + 24} anchor="end">{who}</Words>
        </g>
      ))}
      <rect x={58} y={166} width={284} height={52} rx={5} fill="none" stroke={ORANGE} strokeWidth={2} />
      <Words x={200} y={197} anchor="middle" fill={ORANGE}>one edited line</Words>
    </Drawing>
  );
}

/** The edit to `validate`: nine tests of 297. */
export function Testmon() {
  return (
    <Drawing height={222} label="For the edit to validate, testmon ran 9 of 297 tests">
      <Words x={2} y={16} fill={IVORY} size={13}>the edit to validate</Words>
      <Words x={398} y={16} anchor="end">one square, one test</Words>
      <Cells count={297} lit={9} columns={27} y={30} colour={ORANGE} />
      <Words x={2} y={214} fill={ORANGE}>■ testmon ran 9</Words>
      <Words x={398} y={214} anchor="end">of 297</Words>
    </Drawing>
  );
}

const TESTS = [52, 88, 124, 160];
const MODULES = ["queryObserver", "streamedQuery", "mutationObserver"];

/** Every import passes one file, so every test is connected to every module. */
export function Barrel() {
  return (
    <Drawing height={200} label="Four tests import index.ts, which exports every module shown, so an edit to one module is connected to all four tests">
      <Words x={2} y={18} fill={IVORY} size={13}>tests</Words>
      <Words x={398} y={18} anchor="end" fill={IVORY} size={13}>modules</Words>
      {TESTS.map((y) => (
        <g key={y}>
          <line x1={22} y1={y} x2={136} y2={106} stroke={ORANGE} strokeWidth={2} />
          <circle cx={14} cy={y} r={8} fill={IVORY} />
        </g>
      ))}
      <Box x={136} y={84} width={84} height={44} stroke={IVORY} />
      <Words x={178} y={110} anchor="middle" fill={IVORY}>index.ts</Words>
      {MODULES.map((module, row) => (
        <g key={module}>
          <line x1={220} y1={106} x2={268} y2={54 + row * 52} stroke={row === 0 ? ORANGE : WARM} strokeWidth={2} />
          <Box x={268} y={36 + row * 52} width={130} height={36} stroke={row === 0 ? ORANGE : WARM} />
          <Words x={333} y={58 + row * 52} anchor="middle" fill={row === 0 ? ORANGE : QUIET}>{module}</Words>
        </g>
      ))}
    </Drawing>
  );
}

/** The two bodies the trace stored, in the colours they have. */
const READS = [
  { x: 2, title: "first load", fill: "#cf222e" },
  { x: 218, title: "second load", fill: "#0969da" },
];

/** One URL, two pictures. */
export function Trace() {
  return (
    <Drawing height={196} label="Two loads of the same card and the same URL show a red picture, then a blue one">
      {READS.map(({ x, title, fill }) => (
        <g key={title}>
          <Words x={x} y={18} fill={IVORY} size={13}>{title}</Words>
          <Box x={x} y={30} width={180} height={112} />
          <rect x={x + 16} y={50} width={52} height={12} rx={2} fill={WARM} />
          <rect x={x + 16} y={74} width={36} height={10} rx={2} fill={WARM} />
          <rect x={x + 92} y={46} width={72} height={80} rx={4} fill={fill} />
        </g>
      ))}
      <Words x={200} y={180} anchor="middle" fill={ORANGE}>both: GET /dynamic-image.svg</Words>
    </Drawing>
  );
}
