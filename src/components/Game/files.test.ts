import { afterEach, expect, test, vi } from "vitest";
import { fetchGame, readDecks } from "./files";

const loadCards = async (dir: string) => readDecks((await fetchGame(dir)).cards);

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

test("gameSetup.json names the decks, which keep their own columns", async () => {
  respond({
    "gameSetup.json": JSON.stringify({ Decks: ["hero", "room"] }),
    "hero.csv": "id,cardName,cardType,power\n1,Knight,Hero,5\n",
    "room.csv": "id,cardName,cardType,gold\n1,Vault,Room,9\n",
  });
  const cards = await loadCards("data/set");
  expect(cards.map((c) => c.key)).toEqual(["hero/1#1", "room/1#1"]);
  expect(cards.map((c) => c.deck)).toEqual(["hero", "room"]);
  expect(cards[0]).toHaveProperty("power");
  expect(cards[0]).not.toHaveProperty("gold");
});

test("a set whose setup names no decks has no cards", async () => {
  respond({ "gameSetup.json": "{}" });
  expect(await loadCards("data")).toEqual([]);
});

test("a row repeated is a card the deck holds twice", () => {
  const cards = readDecks([{ name: "a.csv", text: "id,cardName,cardType\n1,A,Unit\n1,A,Unit\n" }]);
  expect(cards.map((c) => c.key)).toEqual(["a/1#1", "a/1#2"]);
});
