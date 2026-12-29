import { describe, expect, test } from "vitest";
import { createGameStore, GameStore, seatCount, tableSize } from "store/game";
import { SHARED_AREA, toBoard } from "components/Game/scenario";

const setup = JSON.stringify({
  MaxPlayers: 4,
  SharedZones: [{ RowName: "Shared", Zones: [
    { Name: "Deck", CardDisplay: "faceDown", ZoneType: 0 },
    { Name: "Discard", CardDisplay: "faceUp", ZoneType: 0 },
  ] }],
  PlayerZones: [{ RowName: "Player", Zones: [{ Name: "Hand", CardDisplay: "both", ZoneType: 1 }] }],
});
const scenario = JSON.stringify({
  players: 2,
  setup: { shared: [{ instance: "c", into: "Deck" }] },
  start: { player: [{ move: 1, from: "Shared.Discard", to: "Hand" }] },
});
const csv = "id,cardName,cardType\n1,A,x\n2,B,x\n3,C,x\n";

function started(): GameStore {
  const store = createGameStore();
  store.dispatch({
    type: "game/load",
    files: { cards: [{ name: "c.csv", text: csv }], setup, templates: null, scenario },
  });
  return store;
}
const ids = (store: GameStore, zone: string) => store.getState().game.zones[zone].map((c) => c.instanceId);

describe("a held card", () => {
  test("leaves its zone for the shared area, and answers only to its holder", () => {
    const store = started();
    store.apply({ type: "card/grab", id: "c2", at: { x: 5, y: 6 } }, "ann");
    expect(ids(store, "Shared-Deck")).toEqual(["c1", "c3"]);
    expect(store.getState().game.zones[SHARED_AREA]).toMatchObject([{ instanceId: "c2", x: 5, y: 6 }]);

    expect(store.apply({ type: "card/rotate", id: "c2", delta: 90 }, "bob")).toBe(false);
    expect(store.apply({ type: "card/grab", id: "c2", at: { x: 0, y: 0 } }, "bob")).toBe(false);
    expect(store.apply({ type: "card/drop", id: "c2", zone: "Shared-Discard", at: { x: 0, y: 0 } }, "bob")).toBe(false);

    expect(store.apply({ type: "card/rotate", id: "c2", delta: 90 }, "ann")).toBe(true);
    store.apply({ type: "card/drop", id: "c2", zone: "Shared-Discard", at: { x: 0, y: 0 } }, "ann");
    expect(ids(store, "Shared-Discard")).toEqual(["c2"]);
    expect(store.getState().game.zones["Shared-Discard"][0].rotation).toBe(90);
    expect(store.getState().held).toEqual({});
  });

  test("drops before a named card, and onto the shared area at a point", () => {
    const store = started();
    store.apply({ type: "card/grab", id: "c3", at: { x: 0, y: 0 } }, "ann");
    store.apply({ type: "card/drop", id: "c3", zone: "Shared-Deck", before: "c1", at: { x: 0, y: 0 } }, "ann");
    expect(ids(store, "Shared-Deck")).toEqual(["c3", "c1", "c2"]);

    store.apply({ type: "card/grab", id: "c1", at: { x: 0, y: 0 } }, "ann");
    store.apply({ type: "card/drop", id: "c1", zone: SHARED_AREA, at: { x: 9, y: 8 } }, "ann");
    expect(store.getState().game.zones[SHARED_AREA]).toMatchObject([{ instanceId: "c1", x: 9, y: 8 }]);
  });

  test("is put down in place when its holder has gone", () => {
    const store = started();
    store.apply({ type: "card/grab", id: "c1", at: { x: 1, y: 2 } }, "ann");
    store.apply({ type: "card/release", id: "c1", at: { x: 7, y: 7 } }, "host");
    expect(store.getState().held).toEqual({});
    expect(store.getState().game.zones[SHARED_AREA]).toMatchObject([{ instanceId: "c1", x: 7, y: 7 }]);
  });
});

describe("the store", () => {
  test("passes on what this player does, not what others did", () => {
    const store = started();
    const seen: string[] = [];
    store.onAction((a) => seen.push(a.type));
    store.dispatch({ type: "card/flip", id: "c1" });
    store.dispatch({ type: "local/setupOpen", open: true });
    store.apply({ type: "card/flip", id: "c2" }, "ann");
    expect(seen).toEqual(["card/flip"]);
  });

  test("a snapshot carries the game and the table, and leaves the viewer's own view alone", () => {
    const a = started();
    a.dispatch({ type: "table/change", change: { custom: true } });
    a.dispatch({ type: "card/rotate", id: "c1", delta: 180 });
    const b = createGameStore();
    b.dispatch({ type: "local/viewSeat", seat: 1 });
    b.restore(a.snapshot());
    expect(b.getState().game.zones).toEqual(a.getState().game.zones);
    expect(b.getState().table).toEqual(a.getState().table);
    expect(b.getState().local.viewSeat).toBe(1);
  });

  test("the player count stays within the game's, and survives a reset", () => {
    const store = started();
    expect(store.getState().game.players).toBe(2);
    store.dispatch({ type: "players/set", players: 9, positions: {} });
    expect(store.getState().game.players).toBe(4);
    expect(ids(store, "Hand-4")).toEqual([]);
    store.dispatch({ type: "game/reset" });
    expect(store.getState().game.players).toBe(4);
    store.dispatch({ type: "game/load", files: store.getState().game.files });
    expect(store.getState().game.players).toBe(2);
  });

  test("there are never fewer seats than players", () => {
    const store = started();
    store.dispatch({ type: "seats/set", seats: 4 });
    expect(seatCount(store.getState().table, store.getState().game.players)).toBe(4);
    store.dispatch({ type: "seats/set", seats: 1 });
    expect(seatCount(store.getState().table, store.getState().game.players)).toBe(2);
  });

  test("a size stepped to holds until the seats change", () => {
    const store = started();
    const width = () => {
      const { table, game } = store.getState();
      return tableSize(table, seatCount(table, game.players)).width;
    };
    expect(width()).toBe(100);
    store.dispatch({ type: "table/change", change: { sizeFor: 8 } });
    expect(width()).toBe(200);
    store.dispatch({ type: "seats/set", seats: 3 });
    expect(width()).toBe(150);

    store.dispatch({ type: "table/change", change: { sizeFor: 8 } });
    // A third player takes the empty seat, so the table is as it was.
    store.dispatch({ type: "players/set", players: 3, positions: {} });
    expect(width()).toBe(200);
    store.dispatch({ type: "players/set", players: 4, positions: {} });
    expect(width()).toBe(150);
  });

  test("a saved board goes back on the table, and new looks leave it there", () => {
    const store = started();
    store.dispatch({ type: "card/rotate", id: "c2", delta: 90 });
    const saved = JSON.stringify(toBoard(store.getState().game.zones, 2));
    store.dispatch({ type: "game/reset" });
    store.dispatch({ type: "board/load", text: saved });
    expect(toBoard(store.getState().game.zones, 2)).toEqual(JSON.parse(saved));

    const { zones } = store.getState().game;
    store.dispatch({ type: "game/upload", files: { templates: "null" } });
    expect(store.getState().game.zones).toBe(zones);
  });

  test("an uploaded deck replaces the one of its name", () => {
    const store = started();
    store.dispatch({
      type: "game/upload",
      files: { cards: [{ name: "c.csv", text: "id,cardName,cardType\n9,Z,x\n" }, { name: "d.csv", text: "id,cardName,cardType\n1,Y,x\n" }] },
    });
    expect(store.getState().game.cards.map((c) => c.key)).toEqual(["c/9#1", "d/1#1"]);
    expect(store.getState().game.zones["Shared-Deck"]).toMatchObject([{ card: "c/9#1" }]);
  });

  test("removing a player keeps their cards, and invalid files change nothing", () => {
    const store = started();
    store.dispatch({ type: "players/set", players: 1, positions: {} });
    expect(store.getState().game.players).toBe(1);
    const before = store.getState();
    expect(() => store.dispatch({ type: "game/upload", files: { setup: "{nope" } })).toThrow();
    expect(store.getState()).toBe(before);
  });

  test("a table's unit can change without resizing it", () => {
    const store = started();
    store.dispatch({ type: "table/change", change: { custom: true } });
    const { size } = store.getState().table;
    store.dispatch({ type: "table/change", change: { unit: "in" } });
    expect(store.getState().table.size.width).toBeCloseTo(size.width / 2.54, 0);
  });
});
