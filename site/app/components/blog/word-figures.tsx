import { Box, Drawing, GREEN, IVORY, ORANGE, QUIET, WARM, Words } from "./parts";

const TYPED = ["foc", "ocu", "cus", "usm", "sma", "man", "ang", "nge", "ger"];
const WRITTEN = ["foc", "ocu", "cus", "usm", "sma", "man", "ana", "nag", "age", "ger"];
const LEFT = [
  { files: 1260, step: "all files" },
  { files: 131, step: "has one whole half" },
  { files: 86, step: "has 5 of 9 pieces" },
  { files: 13, step: "read, and right" },
];

/** The typed word and the written one in threes, and the files each step leaves. */
export function Trigrams() {
  const rows = [
    { y: 14, word: "focusmanger", pieces: TYPED, other: WRITTEN },
    { y: 78, word: "focusmanager", pieces: WRITTEN, other: TYPED },
  ];
  return (
    <Drawing height={276} label="Seven of the nine pieces of the misspelled word are also in the correct one; the pieces leave 86 of 1,260 files to read, and 13 of them match">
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
          <rect x={150} y={147 + at * 30} width={Math.max(3, (200 * files) / 1260)} height={18} rx={2} fill={at === 3 ? ORANGE : IVORY} />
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

const EDITS = [
  { edit: "a comment", text: true, tree: false },
  { edit: "extra spaces", text: true, tree: false },
  { edit: "a docstring", text: true, tree: true },
  { edit: "the code", text: true, tree: true },
];

/** Four edits, and which of two fingerprints each one changes. */
export function Fingerprints() {
  return (
    <Drawing height={196} label="Every edit changes the fingerprint of the text; a comment and extra spaces leave the fingerprint of the tree the same">
      <Words x={2} y={16} fill={IVORY} size={13}>you edit</Words>
      <Words x={204} y={16} anchor="middle" fill={IVORY} size={13}>the text</Words>
      <Words x={332} y={16} anchor="middle" fill={IVORY} size={13}>the tree</Words>
      {EDITS.map(({ edit, text, tree }, row) => {
        const y = 32 + row * 40;
        return (
          <g key={edit}>
            <Words x={2} y={y + 20}>{edit}</Words>
            {[text, tree].map((changed, column) => (
              <g key={column}>
                <Box x={148 + column * 128} y={y} width={112} height={30} stroke={changed ? ORANGE : WARM} />
                <Words x={204 + column * 128} y={y + 20} anchor="middle" fill={changed ? ORANGE : QUIET}>
                  {changed ? "different" : "the same"}
                </Words>
              </g>
            ))}
          </g>
        );
      })}
    </Drawing>
  );
}
