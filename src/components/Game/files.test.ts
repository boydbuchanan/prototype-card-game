import { afterEach, expect, test, vi } from "vitest";
import { loadCards } from "./files";

const respond = (files: Record<string, string>) =>
  vi.stubGlobal("fetch", vi.fn((url: string) => {
    const hit = Object.keys(files).find((name) => url.endsWith(`/${name}`));
    return Promise.resolve(
      hit === undefined
        ? new Response("<html></html>", { status: 200 })
        : new Response(files[hit], { status: 200 })
    );
  }));

afterEach(() => vi.unstubAllGlobals());

test("a set without decks.json is a single cards.csv", async () => {
  respond({ "cards.csv": "id,cardName,cardType\n1,A,Unit\n" });
  const cards = await loadCards("data");
  expect(cards.map((c) => c.id)).toEqual(["1"]);
});

test("decks.json lists CSVs that keep their own columns in one catalogue", async () => {
  respond({
    "decks.json": JSON.stringify(["hero.csv", "room.csv"]),
    "hero.csv": "id,cardName,cardType,power\n1,Knight,Hero,5\n",
    "room.csv": "id,cardName,cardType,gold\n101,Vault,Room,9\n",
  });
  const cards = await loadCards("data/set");
  expect(cards.map((c) => c.id)).toEqual(["1", "101"]);
  expect(cards[0]).toHaveProperty("power");
  expect(cards[0]).not.toHaveProperty("gold");
  expect(cards[1]).toHaveProperty("gold");
});
