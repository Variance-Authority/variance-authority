import { Box, Drawing, GREEN, IVORY, ORANGE, QUIET, WARM, Words } from "./parts";

const MODULES = [
  { file: "bell.js", call: "ring", ran: 0 },
  { file: "lamp.js", call: "light", ran: 1 },
];

/** One test loads both files, and one counter says which of them it ran. */
export function Counters() {
  return (
    <Drawing height={172} label="The lamp test loads bell.js and lamp.js through index.js; the counter in ring says 0 and the counter in light says 1">
      <Words x={2} y={16} fill={IVORY} size={13}>the test</Words>
      <Words x={398} y={16} anchor="end" fill={IVORY} size={13}>what it ran</Words>
      <Box x={2} y={68} width={82} height={40} stroke={IVORY} />
      <Words x={43} y={92} anchor="middle" fill={IVORY}>lamp test</Words>
      <line x1={84} y1={88} x2={116} y2={88} stroke={WARM} strokeWidth={2} />
      <Box x={116} y={68} width={78} height={40} />
      <Words x={155} y={92} anchor="middle">index.js</Words>
      {MODULES.map(({ file, call, ran }, row) => {
        const y = 34 + row * 68;
        return (
          <g key={file}>
            <line x1={194} y1={88} x2={226} y2={y + 20} stroke={WARM} strokeWidth={2} />
            <Box x={226} y={y} width={78} height={40} stroke={ran === 0 ? WARM : ORANGE} />
            <Words x={265} y={y + 24} anchor="middle" fill={ran === 0 ? QUIET : ORANGE}>{file}</Words>
            <Words x={398} y={y + 24} anchor="end" fill={ran === 0 ? QUIET : ORANGE}>{`${call}: ${ran}`}</Words>
          </g>
        );
      })}
      <Words x={2} y={166}>loaded: both files</Words>
      <Words x={398} y={166} anchor="end" fill={ORANGE}>ran: one</Words>
    </Drawing>
  );
}

const MUTANTS = 16;

/** Sixteen changes to code that exists, and one condition that does not: the post asks the reader to find it. */
export function Mutants() {
  return (
    <Drawing height={150} label="Sixteen mutants of existing code were killed; the missing condition had no mutant">
      <Words x={2} y={18} fill={IVORY} size={13}>code somebody wrote</Words>
      {Array.from({ length: MUTANTS }, (_, mutant) => (
        <rect key={mutant} x={2 + (mutant % 8) * 30} y={36 + Math.floor(mutant / 8) * 30} width={22} height={22} rx={3} fill={GREEN} />
      ))}
      <Words x={2} y={124} fill={GREEN}>16 mutants, 16 killed</Words>
      <Words x={398} y={18} anchor="end" fill={ORANGE} size={13}>code nobody wrote</Words>
      <Box x={298} y={36} width={100} height={52} stroke={ORANGE} dashed />
      <Words x={348} y={67} anchor="middle" fill={ORANGE}>?</Words>
      <Words x={398} y={124} anchor="end">no mutant</Words>
    </Drawing>
  );
}

const STEPS = [
  { step: "insert", rows: ["first"] },
  { step: "clean up", rows: [] },
  { step: "restart", rows: [] },
  { step: "insert", rows: ["first", "second"] },
];

/** The four steps, and the rows on the screen after each. */
export function Restart() {
  return (
    <Drawing height={176} label="The first row is gone after the cleanup and after the restart, and is back after the next insert">
      {STEPS.map(({ step, rows }, at) => {
        const x = 2 + at * 101;
        const back = at === 3;
        return (
          <g key={at}>
            <Words x={x} y={16} fill={IVORY}>{`${at + 1}. ${step}`}</Words>
            <Box x={x} y={28} width={92} height={92} />
            {rows.map((row, line) => (
              <g key={row}>
                <rect x={x + 8} y={38 + line * 36} width={76} height={28} rx={3} fill={back && line === 0 ? ORANGE : IVORY} />
                <Words x={x + 46} y={56 + line * 36} anchor="middle" fill="#181b1d">{row}</Words>
              </g>
            ))}
            {rows.length === 0 && <Words x={x + 46} y={78} anchor="middle">empty</Words>}
          </g>
        );
      })}
      <path d="M 48 128 C 48 160, 351 160, 351 128" fill="none" stroke={ORANGE} strokeWidth={2} strokeDasharray="5 4" />
      <Words x={200} y={172} anchor="middle" fill={ORANGE}>the first row is back</Words>
    </Drawing>
  );
}

const MOMENTS = [
  { who: "test", at: 2, width: 62, says: "offline", colour: IVORY },
  { who: "mutation", at: 70, width: 70, says: "“paused”", colour: ORANGE },
  { who: "test", at: 146, width: 56, says: "check", colour: IVORY },
  { who: "test", at: 208, width: 62, says: "online", colour: IVORY },
  { who: "mutation", at: 300, width: 98, says: "network? yes", colour: GREEN },
];

/** The test and the mutation share one thread, in the order each has it. */
export function SlowMotion() {
  return (
    <Drawing height={196} label="The network is back before the mutation looks at it for the second time, so the mutation never sleeps">
      <Words x={2} y={14} fill={IVORY} size={13}>test</Words>
      <Words x={2} y={76} fill={IVORY} size={13}>mutation</Words>
      <Words x={2} y={138} fill={IVORY} size={13}>network</Words>
      {MOMENTS.map(({ who, at, width, says, colour }) => {
        const y = who === "test" ? 22 : 84;
        return (
          <g key={at}>
            <Box x={at} y={y} width={width} height={30} stroke={colour} />
            <Words x={at + width / 2} y={y + 19} anchor="middle" fill={colour}>{says}</Words>
          </g>
        );
      })}
      <line x1={285} y1={22} x2={285} y2={172} stroke={WARM} strokeWidth={2} strokeDasharray="4 4" />
      <Words x={285} y={190} anchor="middle">the first gap</Words>
      <rect x={2} y={148} width={236} height={14} rx={3} fill="none" stroke={WARM} strokeWidth={1.5} />
      <rect x={238} y={148} width={160} height={14} rx={3} fill={GREEN} />
      <Words x={120} y={176} anchor="middle">off</Words>
      <Words x={380} y={176} anchor="middle" fill={GREEN}>on</Words>
    </Drawing>
  );
}
