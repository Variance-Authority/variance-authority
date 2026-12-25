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
      className="mx-auto block h-auto w-full max-w-md"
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
}

export function Box({ x, y, width, height, stroke = WARM, dashed = false }: BoxProps) {
  return (
    <rect
      x={x}
      y={y}
      width={width}
      height={height}
      rx={5}
      fill="none"
      stroke={stroke}
      strokeWidth={stroke === WARM ? 1.5 : 2}
      strokeDasharray={dashed ? "5 4" : undefined}
    />
  );
}

/** A figure on its own panel, with its caption under it. */
export function Panel({ children, caption }: { readonly children: ReactNode; readonly caption: string }) {
  return (
    <figure className="doc-figure doc-figure-panel">
      {children}
      <figcaption>{caption}</figcaption>
    </figure>
  );
}
