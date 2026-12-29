import { describe, expect, test, vi } from "vitest";
import {
  clampPlayers, deal, emptyZones, findZone, fromBoard, listZones, reconcileZones, seeded,
  SHARED_AREA, Source, toBoard, zoneRows,
} from "./scenario";
import { CardFace, CardZoneType } from "enums";
import { CardData, GameSetup, Scenario, Zones } from "types";

const zone = (Name: string, ZoneType = CardZoneType.Stack, CardDisplay = CardFace.FaceDown) =>
  ({ Name, ZoneType, CardDisplay });

const setup: GameSetup = {
  MinPlayers: 1,
  MaxPlayers: 4,
  SharedZones: [
    { RowName: "Market1", Zones: [zone("Deck"), zone("Row", CardZoneType.Row, CardFace.FaceUp)] },
    { RowName: "Common", Zones: [zone("Actions")] },
  ],
  PlayerZones: [{ RowName: "Player", Zones: [zone("Deck"), zone("Hand", CardZoneType.Row, CardFace.Both)] }],
};

const deckOf = (deck: string, size: number): CardData[] => Array.from({ length: size }, (_, i) => (
  { key: `${deck}/${i + 1}#1`, deck, id: String(i + 1), cardName: `${deck} ${i + 1}`, cardType: "x" }
));
const cards = [...deckOf("market", 8), ...deckOf("starter", 10), ...deckOf("actions", 12)];

const scenario: Scenario = {
  setup: {
    shared: [{ instance: "market", into: "Market1.Deck" }, { instance: "actions", into: "Shared.Actions" }],
    player: [{ instance: "starter", into: "Deck" }],
  },
  start: {
    shared: [
      { shuffle: "Market1.Deck" },
      { move: 3, from: "Market1.Deck", to: "Market1.Row" },
      { shuffle: "Common.Actions" },
    ],
    player: [
      { shuffle: "Deck" },
      { move: 3, from: "Deck", to: "Player.Hand" },
      { move: 2, from: "Shared.Actions", to: "Hand" },
    ],
  },
};
const source: Source = { setup, scenario, cards };

const dealFor = (players: number, seed = 1) => deal(
  source, { zones: emptyZones(setup, players), serial: 0 },
  Array.from({ length: players }, (_, i) => i + 1), true, seeded(seed)
);
const decksIn = (zones: Zones, id: string) => zones[id].map((c) => c.card.split("/")[0]);
const everyCard = (zones: Zones) => Object.values(zones).flat();

describe("zone names", () => {
  test("a player's steps find their own zones first, the shared ones by any of their names", () => {
    expect(findZone(setup, "Deck", 2)?.id).toBe("Deck-2");
    expect(findZone(setup, "Player.Hand", 2)?.id).toBe("Hand-2");
    expect(findZone(setup, "Shared.Deck", 2)?.id).toBe("Market1-Deck");
    expect(findZone(setup, "Market1.Deck", 2)?.id).toBe("Market1-Deck");
    expect(findZone(setup, "Deck")?.id).toBe("Market1-Deck");
    expect(findZone(setup, "Actions", 1)?.id).toBe("Common-Actions");
    expect(findZone(setup, SHARED_AREA)?.id).toBe(SHARED_AREA);
    expect(findZone(setup, "Hand")).toBeNull();
    expect(findZone(setup, "Nowhere", 1)).toBeNull();
  });

  test("listZones and zoneRows mint the same ids", () => {
    const fromRows = [
      ...zoneRows(setup, "shared"), ...zoneRows(setup, "player", 1), ...zoneRows(setup, "player", 2),
    ].flatMap((r) => r.zones).map((z) => z.id);
    expect(listZones(setup, 2).map((z) => z.id)).toEqual(fromRows);
  });
});

describe("dealing a scenario", () => {
  const { zones } = dealFor(2);

  test("each player gets their own instance of the deck", () => {
    expect(zones["Deck-1"]).toHaveLength(7);
    expect(zones["Deck-2"]).toHaveLength(7);
    const dealt = (p: number) => [...zones[`Deck-${p}`], ...zones[`Hand-${p}`]]
      .filter((c) => c.card.startsWith("starter/")).map((c) => c.card).sort();
    expect(dealt(1)).toEqual(deckOf("starter", 10).map((c) => c.key).sort());
    expect(dealt(2)).toEqual(dealt(1));
  });

  test("moves fill the market and hands, and cards take the face of where they land", () => {
    expect(zones["Market1-Deck"]).toHaveLength(5);
    expect(zones["Market1-Row"]).toHaveLength(3);
    expect(zones["Market1-Row"].every((c) => c.faceUp)).toBe(true);
    expect(zones["Market1-Deck"].some((c) => c.faceUp)).toBe(false);
    expect(decksIn(zones, "Hand-1")).toEqual(["starter", "starter", "starter", "actions", "actions"]);
    expect(zones["Common-Actions"]).toHaveLength(8);
  });

  test("every instance has its own id, and a seed always deals the same", () => {
    const all = everyCard(zones);
    expect(new Set(all.map((c) => c.instanceId)).size).toBe(all.length);
    expect(dealFor(2).zones).toEqual(zones);
    expect(dealFor(2, 2).zones).not.toEqual(zones);
  });

  test("a player who joins later is set up the same, leaving the rest alone", () => {
    const table = dealFor(1);
    const fitted = { zones: { ...table.zones, "Deck-2": [], "Hand-2": [] }, serial: table.serial };
    const after = deal(source, fitted, [2], false, seeded(9));
    expect(after.zones["Deck-2"]).toHaveLength(7);
    expect(after.zones["Hand-2"]).toHaveLength(5);
    expect(after.zones["Deck-1"]).toBe(table.zones["Deck-1"]);
    expect(after.zones["Market1-Row"]).toBe(table.zones["Market1-Row"]);
    const all = everyCard(after.zones);
    expect(new Set(all.map((c) => c.instanceId)).size).toBe(all.length);
  });

  test("cards can go to the middle of the table and be dealt from there", () => {
    const middle: Source = { setup, cards, scenario: {
      setup: { shared: [{ instance: "market", into: SHARED_AREA }] },
      start: { player: [{ move: 2, from: SHARED_AREA, to: "Hand" }] },
    } };
    const { zones: z } = deal(middle, { zones: emptyZones(setup, 2), serial: 0 }, [1, 2], true, seeded(1));
    expect(z[SHARED_AREA]).toHaveLength(4);
    expect(z[SHARED_AREA][0]).toMatchObject({ x: 0, y: 0 });
    expect(z["Hand-2"]).toHaveLength(2);
    expect(z["Hand-2"][0].x).toBeUndefined();
  });

  test("a step naming something missing is reported and skipped", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const broken: Source = { setup, cards, scenario: {
      setup: { shared: [{ instance: "nope", into: "Market1.Deck" }, { instance: "market", into: "Nowhere" }] },
    } };
    const { zones: z } = deal(broken, { zones: emptyZones(setup, 1), serial: 0 }, [1], true, seeded(1));
    expect(everyCard(z)).toEqual([]);
    expect(warn).toHaveBeenCalledTimes(2);
    warn.mockRestore();
  });
});

describe("players", () => {
  test("stay within what the game allows, the fewest if unsaid", () => {
    expect(clampPlayers(setup)).toBe(1);
    expect(clampPlayers(setup, 9)).toBe(4);
    expect(clampPlayers(setup, 0)).toBe(1);
    expect(clampPlayers({ MinPlayers: 2, SharedZones: [], PlayerZones: [] })).toBe(2);
  });

  test("one who leaves has their cards moved to the shared area where they sat", () => {
    const { zones } = dealFor(2);
    const first = zones["Hand-2"][0].instanceId;
    const next = reconcileZones(zones, listZones(setup, 1).map((z) => z.id).concat(SHARED_AREA), {
      [first]: { x: 10, y: 20 },
    });
    expect(next["Hand-2"]).toBeUndefined();
    expect(next[SHARED_AREA]).toHaveLength(12);
    expect(next[SHARED_AREA].find((c) => c.instanceId === first)).toMatchObject({ x: 10, y: 20 });
    expect(next["Deck-1"]).toBe(zones["Deck-1"]);
  });
});

describe("a saved board", () => {
  test("comes back as it was, order, turns and places included", () => {
    const { zones } = dealFor(2);
    zones["Hand-1"] = [{ ...zones["Hand-1"][1], rotation: 90, faceUp: false }, zones["Hand-1"][0]];
    zones[SHARED_AREA] = [{ instanceId: "c99", card: "market/1#1", rotation: -270, faceUp: true, x: 3, y: -4 }];
    const saved = JSON.parse(JSON.stringify(toBoard(zones, 2)));
    const loaded = fromBoard(source, saved, 2, 100);
    const bare = (z: Zones) => toBoard(z, 2).zones;
    expect(bare(loaded.zones)).toEqual(bare(zones));
    expect(loaded.zones[SHARED_AREA][0].instanceId).not.toBe("c99");
  });

  test("keeps cards from a zone that has gone, and drops ones with no definition", () => {
    const loaded = fromBoard(source, { players: 1, zones: {
      "Gone-Zone": [{ card: "market/1#1", rotation: 0, faceUp: true }],
      "Deck-1": [{ card: "lost/1#1", rotation: 0, faceUp: true }],
    } }, 1, 0);
    expect(loaded.zones[SHARED_AREA]).toMatchObject([{ card: "market/1#1", x: 0, y: 0 }]);
    expect(loaded.zones["Deck-1"]).toEqual([]);
  });
});
