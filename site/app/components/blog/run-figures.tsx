import { Box, Drawing, GREEN, IVORY, ORANGE, QUIET, WARM, Words } from "./parts";

const ANSWERS = [
  { files: 1063, what: "loaded the file" },
  { files: 979, what: "ran digestString" },
  { files: 46, what: "named by imports" },
  { files: 33, what: "ran fileNameFor" },
];

/** Four counts of test files for one edited file, on one scale. */
export function Counters() {
  return (
    <Drawing height={176} label="1,063 test files loaded the file and 979 ran digestString; following imports named 46, and 33 ran fileNameFor">
      <Words x={2} y={16} fill={IVORY} size={13}>test files, of 1,386</Words>
      {ANSWERS.map(({ files, what }, row) => {
        const y = 34 + row * 36;
        const colour = row === 3 ? ORANGE : IVORY;
        return (
          <g key={what}>
            <Words x={2} y={y + 16} fill={row === 3 ? ORANGE : QUIET}>{what}</Words>
            <rect x={134} y={y} width={216} height={22} rx={3} fill="none" stroke={WARM} strokeWidth={1.5} />
            <rect x={134} y={y} width={Math.max(3, (216 * files) / 1386)} height={22} rx={3} fill={colour} />
            <Words x={398} y={y + 16} anchor="end" fill={colour}>{files.toLocaleString("en-US")}</Words>
          </g>
        );
      })}
    </Drawing>
  );
}

const BEFORE = [10, 20, 30, 40, 50];
const REMOVALS = [
  { call: "remove place −1", list: BEFORE, gone: 4 },
  { call: "remove place −2", list: BEFORE.slice(0, 4), gone: 2 },
  { call: "what is left", list: [10, 20, 40], gone: undefined },
];

/** The second place from the end moves once the last item is gone. */
export function Mutants() {
  return (
    <Drawing height={166} label="After 50 is removed, the second place from the end holds 30 and no longer 40, so 30 is removed and 40 stays">
      {REMOVALS.map(({ call, list, gone }, row) => {
        const y = 4 + row * 54;
        return (
          <g key={call}>
            <Words x={2} y={y + 24} fill={IVORY}>{call}</Words>
            {list.map((item, at) => (
              <g key={item}>
                <Box x={136 + at * 53} y={y} width={46} height={38} stroke={at === gone ? ORANGE : WARM} dashed={at === gone} />
                <Words x={159 + at * 53} y={y + 24} anchor="middle" fill={at === gone ? ORANGE : IVORY}>{item}</Words>
              </g>
            ))}
          </g>
        );
      })}
      <Words x={398} y={136} anchor="end" fill={ORANGE}>40 came back</Words>
    </Drawing>
  );
}

const CHAIRS = [
  { name: "d", x: 94, y: 52 },
  { name: "b", x: 150, y: 148 },
  { name: "c", x: 38, y: 148 },
];

/** Three chairs in a circle, and the fourth one the function looks at. */
export function Ring() {
  return (
    <Drawing height={200} label="The line starts at chair 1 and has three people, so the last one sits on chair 0; the function looks at chair 3, which does not exist">
      <circle cx={94} cy={112} r={66} fill="none" stroke={WARM} strokeWidth={1.5} strokeDasharray="5 4" />
      {CHAIRS.map(({ name, x, y }, chair) => (
        <g key={name}>
          <circle cx={x} cy={y} r={24} fill="#181b1d" stroke={chair === 0 ? GREEN : IVORY} strokeWidth={2} />
          <Words x={x} y={y + 5} anchor="middle" fill={chair === 0 ? GREEN : IVORY} size={15}>{name}</Words>
        </g>
      ))}
      <Words x={94} y={18} anchor="middle">chair 0</Words>
      <Words x={150} y={190} anchor="middle">chair 1</Words>
      <Words x={38} y={190} anchor="middle">chair 2</Words>
      <Words x={200} y={48} fill={IVORY}>starts at chair 1</Words>
      <Words x={200} y={70} fill={IVORY}>three people</Words>
      <Words x={200} y={92} fill={IVORY}>1 + 3 − 1 = 3</Words>
      <Box x={258} y={112} width={48} height={48} stroke={ORANGE} dashed />
      <Words x={282} y={141} anchor="middle" fill={ORANGE} size={15}>?</Words>
      <Words x={282} y={182} anchor="middle" fill={ORANGE}>chair 3</Words>
    </Drawing>
  );
}

const LINES = [
  { name: "line kept", rings: false, y: 52 },
  { name: "line deleted", rings: true, y: 122 },
];

/** Both versions look the same until long after the test has ended. */
export function SlowMotion() {
  return (
    <Drawing height={188} label="The call is aborted and the caller is told at 1 millisecond in both versions, and the test ends; only without the line does the work run 10 seconds later">
      <rect x={104} y={26} width={86} height={138} rx={5} fill="none" stroke={GREEN} strokeWidth={2} />
      <Words x={147} y={16} anchor="middle" fill={GREEN}>the test looks</Words>
      <Words x={398} y={16} anchor="end">nobody looks</Words>
      {LINES.map(({ name, rings, y }) => (
        <g key={name}>
          <Words x={2} y={y + 5} fill={IVORY}>{name}</Words>
          <line x1={112} y1={y} x2={398} y2={y} stroke={WARM} strokeWidth={2} />
          <circle cx={128} cy={y} r={6} fill={IVORY} />
          <circle cx={166} cy={y} r={6} fill={IVORY} />
          <Words x={128} y={y + 24} anchor="middle">abort</Words>
          <Words x={168} y={y + 24} anchor="middle">told</Words>
          {rings && <circle cx={372} cy={y} r={9} fill={ORANGE} />}
          <Words x={398} y={y + 28} anchor="end" fill={rings ? ORANGE : QUIET}>{rings ? "the work runs" : "nothing"}</Words>
        </g>
      ))}
      <Words x={147} y={182} anchor="middle">1 ms</Words>
      <Words x={372} y={182} anchor="middle">10 s</Words>
    </Drawing>
  );
}

const DISTANCES = [
  { steps: "1", percent: 25.4 },
  { steps: "2", percent: 10.7 },
  { steps: "3", percent: 4.1 },
  { steps: "4", percent: 0.7 },
  { steps: "5", percent: 0.1 },
  { steps: "6–10", percent: 0 },
];

/** How many of the connected test files failed, by their distance from the mistake. */
export function Distance() {
  return (
    <Drawing height={206} label={`Of the connected test files, ${DISTANCES.map(({ steps, percent }) => `${percent}% failed at distance ${steps}`).join(", ")}`}>
      <Words x={398} y={16} anchor="end" fill={IVORY} size={13}>test files that noticed</Words>
      {DISTANCES.map(({ steps, percent }, at) => {
        const height = percent * 5.2;
        const x = 8 + at * 66;
        return (
          <g key={steps}>
            {percent > 0 && <rect x={x} y={170 - height} width={50} height={Math.max(1, height)} rx={2} fill={at === 0 ? ORANGE : IVORY} />}
            <Words x={x + 25} y={162 - height} anchor="middle" fill={at === 0 ? ORANGE : IVORY}>{percent === 0 ? "none" : `${percent}%`}</Words>
            <Words x={x + 25} y={188} anchor="middle">{steps}</Words>
          </g>
        );
      })}
      <line x1={2} y1={171} x2={398} y2={171} stroke={WARM} strokeWidth={1.5} />
      <Words x={2} y={204}>steps from the mistake</Words>
    </Drawing>
  );
}

const SIZES = [1000, 2000, 4000, 8000];
const SLOW_MS = [38, 171, 748, 3266];
const FAST_MS = [7, 14, 30, 59];

const atX = (subjects: number) => 30 + (subjects / 8000) * 350;
const atY = (ms: number) => 190 - (ms / 3300) * 160;
const path = (ms: number[]) => ms.map((value, at) => `${atX(SIZES[at])},${atY(value)}`).join(" ");

/** Time against size, before and after the fix, with the straight line the first point would continue. */
export function Growth() {
  const straight = SIZES.map((subjects) => (SLOW_MS[0] * subjects) / 1000);
  return (
    <Drawing height={232} label={`Time to find pieces against the number of subjects. Before: ${SLOW_MS.join(", ")} ms. After: ${FAST_MS.join(", ")} ms. A straight line from the first point: ${straight.join(", ")} ms.`}>
      <Words x={2} y={16} fill={ORANGE} size={13}>before: four times per doubling</Words>
      <Words x={2} y={34} fill={GREEN}>dashed: a straight line</Words>
      <Words x={2} y={52} fill={IVORY}>after: twice per doubling</Words>
      <line x1={30} y1={191} x2={392} y2={191} stroke={WARM} strokeWidth={1.5} />
      <polyline points={path(straight)} fill="none" stroke={GREEN} strokeWidth={2} strokeDasharray="5 4" />
      <polyline points={path(FAST_MS)} fill="none" stroke={IVORY} strokeWidth={2.5} />
      <polyline points={path(SLOW_MS)} fill="none" stroke={ORANGE} strokeWidth={2.5} />
      {SIZES.map((subjects, at) => (
        <g key={subjects}>
          <circle cx={atX(subjects)} cy={atY(SLOW_MS[at])} r={3.5} fill={ORANGE} />
          <circle cx={atX(subjects)} cy={atY(FAST_MS[at])} r={3} fill={IVORY} />
          <Words x={atX(subjects)} y={208} anchor="middle">{`${subjects / 1000}k`}</Words>
        </g>
      ))}
      <Words x={372} y={26} anchor="end" fill={ORANGE}>3.3 s</Words>
      <Words x={2} y={228}>subjects</Words>
    </Drawing>
  );
}
