import { expect, test } from "vitest";
import { SHAPE_NAMES, shapeSvg } from "./shapes";

test("every named shape draws", () => {
  expect(SHAPE_NAMES).toEqual(expect.arrayContaining([
    "circle", "square", "triangle", "diamond", "pentagon", "hexagon", "octagon", "heart",
    "star4", "star5", "star6", "chevron", "arrow", "gonfalon", "pennon",
  ]));
  SHAPE_NAMES.forEach((shape) => expect(shapeSvg({ shape })).toContain("<svg"));
});

test("an unknown shape draws nothing", () => {
  expect(shapeSvg({ shape: "blob" })).toBeUndefined();
});

test("fill, stroke and width reach the drawing", () => {
  const svg = shapeSvg({ shape: "circle", fill: "#fff", stroke: "#d62828", strokeWidth: 4 })!;
  expect(svg).toContain('fill="#fff"');
  expect(svg).toContain('stroke="#d62828"');
  expect(svg).toContain('stroke-width="4"');
});

test("orientation turns the shape", () => {
  expect(shapeSvg({ shape: "arrow" })).toContain("rotate(0 ");
  expect(shapeSvg({ shape: "arrow", orientation: "right" })).toContain("rotate(90 ");
  expect(shapeSvg({ shape: "arrow", orientation: "down" })).toContain("rotate(180 ");
  expect(shapeSvg({ shape: "arrow", orientation: "left" })).toContain("rotate(270 ");
});

test("polygons have the right number of points", () => {
  const count = (shape: string) => /points="([^"]+)"/.exec(shapeSvg({ shape })!)![1].split(" ").length;
  expect([count("triangle"), count("pentagon"), count("hexagon"), count("octagon")]).toEqual([3, 5, 6, 8]);
  expect([count("star4"), count("star5"), count("star6")]).toEqual([8, 10, 12]);
});
