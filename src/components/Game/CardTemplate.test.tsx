import { render } from "@testing-library/react";
import { expect, test } from "vitest";
import CardTemplateContent from "./CardTemplate";
import { CardTemplates } from "types";

const templates: CardTemplates = {
  card: { width: 100, height: 100 },
  styles: {
    red: { shape: "circle", fill: "#fff", color: "#f00" },
    blue: { shape: "circle", fill: "#fff", color: "#00f" },
    plain: { bg: "art/plain.png", color: "#333" },
  },
  templates: {
    default: { regions: [{ rect: [0, 0, 50, 50], column: "n", style: "{kind}" }] },
    fixed: { regions: [{ rect: [0, 0, 50, 50], column: "n", style: "plain" }] },
  },
};

const draw = (card: Record<string, string>, template = "default") => {
  const { container } = render(
    <CardTemplateContent
      card={{ key: "d/1#1", deck: "d", id: "1", cardName: "c", cardType: "t", ...card }}
      template={templates.templates[template]}
      templates={templates}
    />
  );
  return {
    region: container.querySelector<HTMLElement>(".card-region")!,
    text: container.querySelector<HTMLElement>(".card-region-text"),
  };
};

const ring = (region: HTMLElement) => decodeURIComponent(region.style.backgroundImage);

test("a {column} in a style name picks the style from the card", () => {
  const red = draw({ n: "8", kind: "red" });
  expect(ring(red.region)).toContain('stroke="#f00"');
  expect(red.text?.style.color).toBe("rgb(255, 0, 0)");
  expect(ring(draw({ n: "8", kind: "blue" }).region)).toContain('stroke="#00f"');
});

test("an empty or unknown value finds no style, so nothing is drawn", () => {
  for (const kind of ["", "nope"]) {
    const { region, text } = draw({ kind });
    expect(region.style.backgroundImage).toBe("");
    expect(text).toBeNull();
  }
});

test("a style name without braces and a plain bg still work as before", () => {
  const { region, text } = draw({ n: "8" }, "fixed");
  expect(region.style.backgroundImage).toContain("art/plain.png");
  expect(text?.style.color).toBe("rgb(51, 51, 51)");
});
