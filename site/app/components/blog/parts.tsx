import type { ReactNode } from "react";

/** The palette of docs/visual-guidelines.md, and the four shapes the figures share. */
export const IVORY = "#f3f4f6";
export const ORANGE = "#ff4a19";
export const WARM = "#756d67";
export const QUIET = "#8f8580";
export const GREEN = "#7fa28c";

interface DrawingProps {
  readonly label: string;
  readonly height: number;
  readonly children: ReactNode;
}

/** Every figure is 400 wide, so its text stays legible on a 320 px screen. */
export function Drawing({ label, height, children }: DrawingProps) {
  return (
    <svg
      viewBox={`0 0 400 ${height}`}
      className="mx-auto block h-auto w-full max-w-2xl"
      role="img"
      aria-label={label}
    >
      {children}
    </svg>
  );
}

interface WordsProps {
  readonly x: number;
  readonly y: number;
  readonly fill?: string;
  readonly anchor?: "start" | "middle" | "end";
  readonly size?: number;
  readonly children: ReactNode;
}

export function Words({ x, y, fill = QUIET, anchor = "start", size = 12, children }: WordsProps) {
  return (
    <text className="font-mono" x={x} y={y} fill={fill} fontSize={size} textAnchor={anchor}>
      {children}
    </text>
  );
}

interface BoxProps {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly stroke?: string;
  readonly dashed?: boolean;
  readonly fill?: string;
}

export function Box({ x, y, width, height, stroke = WARM, dashed = false, fill = "none" }: BoxProps) {
  return (
    <rect
      x={x}
      y={y}
      width={width}
      height={height}
      rx={5}
      fill={fill}
      stroke={stroke}
      strokeWidth={stroke === WARM ? 1.5 : 2}
      strokeDasharray={dashed ? "5 4" : undefined}
    />
  );
}

interface CellsProps {
  readonly count: number;
  readonly lit: number;
  readonly columns: number;
  readonly y: number;
  readonly colour?: string;
}

/** A square for each item, the first `lit` of them filled. */
export function Cells({ count, lit, columns, y, colour = IVORY }: CellsProps) {
  const pitch = 400 / columns;
  const side = pitch - 4;
  return (
    <>
      {Array.from({ length: count }, (_, item) => (
        <rect
          key={item}
          x={(item % columns) * pitch + 2}
          y={y + Math.floor(item / columns) * pitch}
          width={side}
          height={side}
          rx={2}
          fill={item < lit ? colour : "none"}
          stroke={item < lit ? colour : WARM}
          strokeWidth={1}
        />
      ))}
    </>
  );
}
