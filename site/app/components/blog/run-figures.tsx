import { Box, Cells, Drawing, IVORY, ORANGE, QUIET, WARM, Words } from "./parts";

const EDITS = [
  { y: 34, name: "fileNameFor", files: 33, colour: ORANGE },
  { y: 112, name: "digestString", files: 1057, colour: IVORY },
];
const UNIT_FILES = 1384;

/** One file, two functions, and the unit test files an edit to each selects. */
export function Affected() {
  return (
    <Drawing height={212} label="Of 1,384 unit test files, 33 are selected for an edit to fileNameFor and 1,057 for digestString, two functions in hash.ts">
      <Words x={2} y={16} fill={IVORY} size={13}>hash.ts</Words>
      <Words x={398} y={16} anchor="end">unit test files selected</Words>
      {EDITS.map(({ y, name, files, colour }) => (
        <g key={name}>
          <Words x={2} y={y + 20} fill={colour}>{name}</Words>
          <Words x={398} y={y + 20} anchor="end" fill={colour}>{files.toLocaleString("en-US")}</Words>
          <rect x={2} y={y + 30} width={396} height={22} rx={4} fill="none" stroke={WARM} strokeWidth={1.5} />
          <rect x={2} y={y + 30} width={(396 * files) / UNIT_FILES} height={22} rx={4} fill={colour} />
        </g>
      ))}
      <Words x={2} y={200}>the full bar is all 1,384</Words>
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
