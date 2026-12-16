import { Box, Drawing, GREEN, IVORY, ORANGE, QUIET, WARM, Words } from "./parts";

const TYPED = ["htt", "ttp", "tpr", "pre", "ref", "efe", "fer", "err", "rre", "rer"];
const WRITTEN = ["htt", "ttp", "tpr", "pre", "ref", "efe", "fer", "ere", "rer"];
const LEFT = [
  { files: 2760, step: "all files" },
  { files: 423, step: "has one whole half" },
  { files: 354, step: "has 6 of 10 pieces" },
  { files: 8, step: "read, and right" },
];

/** The typed word and the written one in threes, and the files each step leaves. */
export function Trigrams() {
  const rows = [
    { y: 14, word: "httpreferrer", pieces: TYPED, other: WRITTEN },
    { y: 78, word: "httpreferer", pieces: WRITTEN, other: TYPED },
  ];
  return (
    <Drawing height={276} label="Eight of the ten pieces of the typed word are also in the word in the code; the pieces leave 354 of 2,760 files to read, and 8 of them match">
      {rows.map(({ y, word, pieces, other }) => (
        <g key={word}>
          <Words x={2} y={y} fill={IVORY} size={13}>{word}</Words>
          {pieces.map((piece, at) => {
            const shared = other.includes(piece);
            return (
              <g key={piece}>
                <Box x={2 + at * 40} y={y + 10} width={36} height={26} stroke={shared ? GREEN : ORANGE} dashed={!shared} />
                <Words x={20 + at * 40} y={y + 27} anchor="middle" fill={shared ? IVORY : ORANGE}>{piece}</Words>
              </g>
            );
          })}
        </g>
      ))}
      {LEFT.map(({ files, step }, at) => (
        <g key={step}>
          <Words x={2} y={160 + at * 30}>{step}</Words>
          <rect x={150} y={147 + at * 30} width={Math.max(3, (200 * files) / 2760)} height={18} rx={2} fill={at === 3 ? ORANGE : IVORY} />
          <Words x={398} y={160 + at * 30} anchor="end" fill={at === 3 ? ORANGE : IVORY}>{files.toLocaleString("en-US")}</Words>
        </g>
      ))}
    </Drawing>
  );
}

const CALLS = [
  { name: "bell", to: 0, right: true },
  { name: "band", to: 1, right: false },
  { name: "it", to: undefined, right: false },
];
const CLASSES = ["DoorBell", "WeddingBand"];

/** Three names for one doorbell, and the class each is matched to. */
export function NameMatch() {
  return (
    <Drawing height={204} label="Matched by name, bell goes to DoorBell, band goes to WeddingBand, and it goes nowhere, though all three hold a DoorBell">
      <Words x={2} y={16} fill={IVORY} size={13}>the call</Words>
      <Words x={398} y={16} anchor="end" fill={IVORY} size={13}>matched to</Words>
      {CALLS.map(({ name, to, right }, row) => {
        const y = 32 + row * 58;
        return (
          <g key={name}>
            <Box x={2} y={y} width={112} height={38} />
            <Words x={58} y={y + 24} anchor="middle" fill={IVORY}>{`${name}.ring()`}</Words>
            {to === undefined ? (
              <Words x={126} y={y + 24}>no shared word, no link</Words>
            ) : (
              <>
                <line x1={114} y1={y + 19} x2={266} y2={51 + to * 58} stroke={right ? GREEN : ORANGE} strokeWidth={2} />
                <Words x={190} y={y + 12} anchor="middle" fill={right ? GREEN : ORANGE}>{right ? "right" : "wrong"}</Words>
              </>
            )}
          </g>
        );
      })}
      {CLASSES.map((name, row) => (
        <g key={name}>
          <Box x={266} y={32 + row * 58} width={132} height={38} stroke={IVORY} />
          <Words x={332} y={56 + row * 58} anchor="middle" fill={IVORY}>{name}</Words>
        </g>
      ))}
    </Drawing>
  );
}

const VIEWS = ["text", "tokens", "tree", "program"];
const EDITS = [
  { edit: "a comment", seen: 1 },
  { edit: "parentheses", seen: 2 },
  { edit: "a docstring", seen: 4 },
  { edit: "same result", seen: 4 },
];

/** Four edits, and how far down the language each one is still visible. */
export function Fingerprints() {
  return (
    <Drawing height={206} label="A comment changes only the text; extra parentheses change the text and the tokens; a docstring, and arithmetic with the same result, change the tree and the program too">
      <Words x={2} y={16} fill={IVORY} size={13}>you edit</Words>
      {VIEWS.map((view, column) => (
        <Words key={view} x={142 + column * 74} y={16} anchor="middle" fill={IVORY} size={13}>{view}</Words>
      ))}
      {EDITS.map(({ edit, seen }, row) => {
        const y = 32 + row * 44;
        return (
          <g key={edit}>
            <Words x={2} y={y + 21}>{edit}</Words>
            {VIEWS.map((view, column) => {
              const changed = column < seen;
              return (
                <g key={view}>
                  <Box x={108 + column * 74} y={y} width={68} height={32} stroke={changed ? ORANGE : WARM} dashed={!changed} />
                  <Words x={142 + column * 74} y={y + 21} anchor="middle" fill={changed ? ORANGE : QUIET}>
                    {changed ? "changed" : "same"}
                  </Words>
                </g>
              );
            })}
          </g>
        );
      })}
    </Drawing>
  );
}
