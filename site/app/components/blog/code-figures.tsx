import { Box, Cells, Drawing, GREEN, IVORY, ORANGE, QUIET, WARM, Words } from "./parts";

/** 160 test files named at depth ten; the 68 that ran the method are filled. */
export function Codegraph() {
  return (
    <Drawing height={216} label="Of the 160 test files the call graph connects to the method, 68 ran it">
      <Words x={0} y={16} fill={IVORY} size={13}>onQueryUpdate</Words>
      <Words x={400} y={16} anchor="end">one square, one test file</Words>
      <Cells count={160} lit={68} columns={20} y={32} />
      <Words x={2} y={210} fill={IVORY}>■ ran it: 68</Words>
      <Words x={398} y={210} anchor="end">□ connected only: 92</Words>
    </Drawing>
  );
}

/** One deleted line: the fact has no link to it, the record does. */
export function TraceDecay() {
  return (
    <Drawing height={212} label="The deleted line is linked to the test record, and not to the remembered fact">
      <Box x={2} y={30} width={150} height={60} />
      <Words x={14} y={54} fill={IVORY}>remembered fact</Words>
      <Words x={14} y={76}>trust 0.70</Words>
      <Box x={2} y={132} width={150} height={60} stroke={IVORY} />
      <Words x={14} y={156} fill={IVORY}>test record</Words>
      <Words x={14} y={178}>4 of 188 files</Words>
      <Box x={248} y={80} width={150} height={60} stroke={ORANGE} />
      <Words x={260} y={104} fill={ORANGE}>deleted line</Words>
      <Words x={260} y={126}>queryClient.ts</Words>
      <line x1={152} y1={60} x2={196} y2={60} stroke={WARM} strokeWidth={2} strokeDasharray="5 4" />
      <Words x={204} y={64}>no link</Words>
      <path d="M 248 110 C 200 110, 200 162, 152 162" fill="none" stroke={IVORY} strokeWidth={2} />
    </Drawing>
  );
}

const ASKED = ["tab", "come back", "refetch"];
const WRITTEN = ["visibilitychange", "focused", "onFocus"];

/** The newcomer's words and the file's words, with no word in both. */
export function CodeSearch() {
  return (
    <Drawing height={204} label="The words in the question and the words in focusManager.ts do not overlap">
      <Words x={2} y={18} fill={IVORY} size={13}>the question</Words>
      <Words x={398} y={18} anchor="end" fill={IVORY} size={13}>focusManager.ts</Words>
      {ASKED.map((word, row) => (
        <g key={word}>
          <Box x={2} y={36 + row * 48} width={120} height={34} />
          <Words x={62} y={58 + row * 48} anchor="middle">{word}</Words>
        </g>
      ))}
      {WRITTEN.map((word, row) => (
        <g key={word}>
          <Box x={258} y={36 + row * 48} width={140} height={34} stroke={IVORY} />
          <Words x={328} y={58 + row * 48} anchor="middle" fill={IVORY}>{word}</Words>
        </g>
      ))}
      <line x1={190} y1={36} x2={190} y2={166} stroke={ORANGE} strokeWidth={2} strokeDasharray="5 4" />
      <Words x={190} y={194} anchor="middle" fill={ORANGE}>no word in common</Words>
    </Drawing>
  );
}

const MUTANTS = 16;

/** Sixteen conditions that exist, and one that does not. */
export function Stryker() {
  return (
    <Drawing height={150} label="Sixteen mutants of existing code were killed; the missing condition had no mutant">
      <Words x={2} y={18} fill={IVORY} size={13}>code somebody wrote</Words>
      {Array.from({ length: MUTANTS }, (_, mutant) => (
        <rect
          key={mutant}
          x={2 + (mutant % 8) * 30}
          y={36 + Math.floor(mutant / 8) * 30}
          width={22}
          height={22}
          rx={3}
          fill={GREEN}
        />
      ))}
      <Words x={2} y={124} fill={GREEN}>16 mutants, 16 killed</Words>
      <Words x={398} y={18} anchor="end" fill={ORANGE} size={13}>code nobody wrote</Words>
      <Box x={298} y={36} width={100} height={52} stroke={ORANGE} dashed />
      <Words x={348} y={67} anchor="middle" fill={ORANGE}>key in b?</Words>
      <Words x={398} y={124} anchor="end" fill={QUIET}>no mutant</Words>
    </Drawing>
  );
}

const HISTORIES = [0, 1, 2, 3, 4];

/** Generated histories all pass a fork on the same side. */
export function Oracles() {
  return (
    <Drawing height={200} label="Every generated history continues past the guard; none takes the branch where cleanup has started">
      <Words x={2} y={18} fill={IVORY} size={13}>generated histories</Words>
      {HISTORIES.map((history) => (
        <path
          key={history}
          d={`M 2 ${46 + history * 26} C 110 ${46 + history * 26}, 120 ${88 + history * 6}, 200 ${88 + history * 6} S 300 ${50 + history * 6}, 398 ${50 + history * 6}`}
          fill="none"
          stroke={history === 2 ? IVORY : WARM}
          strokeWidth={2}
        />
      ))}
      <path d="M 206 112 C 260 112, 280 160, 398 160" fill="none" stroke={ORANGE} strokeWidth={3} strokeDasharray="6 5" />
      <circle cx={200} cy={100} r={18} fill="#181b1d" stroke={IVORY} strokeWidth={2} />
      <Words x={200} y={104} anchor="middle" fill={IVORY}>if</Words>
      <Words x={398} y={38} anchor="end">cleanup not started</Words>
      <Words x={398} y={186} anchor="end" fill={ORANGE}>cleanup started: never taken</Words>
    </Drawing>
  );
}
