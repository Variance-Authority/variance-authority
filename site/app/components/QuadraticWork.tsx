const CELL = 20;

/** An n by n square of reads: one row for each call, one column for each comment it reads. The first row is what one pass reads. */
function Reads({ x, y, n }: { x: number; y: number; n: number }) {
  const cells = Array.from({ length: n * n }, (_, index) => ({ row: Math.floor(index / n), column: index % n }));
  return (
    <g>
      {cells.map(({ row, column }) => (
        <rect
          key={`${row}-${column}`}
          x={x + column * CELL + 1.5}
          y={y + row * CELL + 1.5}
          width={CELL - 3}
          height={CELL - 3}
          rx="3"
          fill={row === 0 ? "#7fa28c" : "#FF4A19"}
          fillOpacity={row === 0 ? 1 : 0.85}
        />
      ))}
    </g>
  );
}

/** Four comments beside eight: the reads of a loop inside a loop fill a square, and one pass reads one row of it. */
export default function QuadraticWork() {
  return (
    <svg
      viewBox="0 0 400 250"
      className="block h-auto w-full"
      role="img"
      aria-label="Four comments take 16 reads in a loop inside a loop, and eight comments take 64. One pass takes 4 reads, then 8."
    >
      <rect width="400" height="250" rx="8" fill="#181B1D" />
      <g fontFamily="ui-sans-serif, system-ui, sans-serif" fill="#F3F4F6">
        <text x="40" y="34" fontSize="15" fontWeight="600">4 comments</text>
        <text x="200" y="34" fontSize="15" fontWeight="600">8 comments</text>
        <Reads x={40} y={48} n={4} />
        <Reads x={200} y={48} n={8} />
        <text x="40" y="152" fontSize="14">16 reads</text>
        <text x="40" y="172" fontSize="14" fill="#7fa28c">4 in one pass</text>
        <text x="200" y="232" fontSize="14">64 reads</text>
        <text x="272" y="232" fontSize="14" fill="#7fa28c">8 in one pass</text>
      </g>
    </svg>
  );
}
