export type Orientation = "up" | "right" | "down" | "left";

type Point = [number, number];
const C = 50, R = 46;   // viewBox 0-100, leaving room for the stroke

/** n points on a circle, the first straight up. */
const ring = (n: number, offset = 0): Point[] =>
  Array.from({ length: n }, (_, i) => {
    const a = ((i + offset) * 2 * Math.PI) / n - Math.PI / 2;
    return [C + R * Math.cos(a), C + R * Math.sin(a)];
  });

/** Outer and inner points alternate. */
const star = (points: number, inner: number): Point[] =>
  Array.from({ length: points * 2 }, (_, i) => {
    const r = i % 2 === 0 ? R : R * inner;
    const a = (i * Math.PI) / points - Math.PI / 2;
    return [C + r * Math.cos(a), C + r * Math.sin(a)];
  });

// Every shape is drawn pointing up.
const SHAPES: Record<string, Point[] | string> = {
  square:   [[6, 6], [94, 6], [94, 94], [6, 94]],
  diamond:  [[50, 4], [96, 50], [50, 96], [4, 50]],
  triangle: [[50, 6], [95, 92], [5, 92]],
  pentagon: ring(5),
  hexagon:  ring(6),
  octagon:  ring(8, 0.5),
  star4:    star(4, 0.4),
  star5:    star(5, 0.4),
  star6:    star(6, 0.55),
  chevron:  [[6, 60], [50, 16], [94, 60], [94, 84], [50, 40], [6, 84]],
  arrow:    [[50, 6], [92, 48], [66, 48], [66, 94], [34, 94], [34, 48], [8, 48]],
  gonfalon: [[18, 8], [82, 8], [82, 92], [50, 72], [18, 92]],
  pennon:   [[50, 4], [74, 96], [26, 96]],
  heart: "M50 90 C10 60 4 34 22 18 C36 6 50 16 50 28 C50 16 64 6 78 18 C96 34 90 60 50 90 Z",
};

export const SHAPE_NAMES = ["circle", ...Object.keys(SHAPES)];

const TURN: Record<Orientation, number> = { up: 0, right: 90, down: 180, left: 270 };

export interface ShapeSpec {
  shape: string;
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  orientation?: Orientation;
}

/** The shape as SVG text, or undefined for a name we don't know. */
export function shapeSvg({
  shape, fill = "none", stroke = "none", strokeWidth = 6, orientation = "up",
}: ShapeSpec): string | undefined {
  const paint = `fill="${fill}" stroke="${stroke}" stroke-width="${strokeWidth}" stroke-linejoin="round"`;
  const def = SHAPES[shape];
  const body =
    shape === "circle" ? `<circle cx="50" cy="50" r="${R}" ${paint}/>`
    : typeof def === "string" ? `<path d="${def}" ${paint}/>`
    : def ? `<polygon points="${def.map((p) => p.map((n) => +n.toFixed(2)).join(",")).join(" ")}" ${paint}/>`
    : undefined;
  return body && `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><g transform="rotate(${TURN[orientation]} 50 50)">${body}</g></svg>`;
}
