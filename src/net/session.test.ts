// @vitest-environment node
import { afterEach, expect, test, vi } from "vitest";
import http from "node:http";
import { AddressInfo } from "node:net";
import { attachRooms } from "../../server/rooms.js";
import { createGameStore, GameStore } from "store/game";
import { createSession, Session } from "net/session";
import { SHARED_AREA } from "components/Game/scenario";

const setup = JSON.stringify({
  SharedZones: [{ RowName: "Shared", Zones: [{ Name: "Deck", CardDisplay: "faceDown", ZoneType: 0 }] }],
  PlayerZones: [],
});
const files = {
  cards: [{ name: "c.csv", text: "id,cardName,cardType\n1,A,x\n2,B,x\n" }],
  setup, templates: null, scenario: JSON.stringify({ setup: { shared: [{ instance: "c", into: "Deck" }] } }),
};

const servers: http.Server[] = [];
const sessions: Session[] = [];
afterEach(() => {
  sessions.splice(0).forEach((s) => s.leave());
  servers.splice(0).forEach((s) => s.closeAllConnections());
});

async function start(maxRoomBytes = 1024 * 1024) {
  const server = http.createServer();
  // Relayed, since there is no WebRTC to be had here.
  attachRooms(server, { port: 0, stun: [], relay: true, maxRoomBytes });
  await new Promise<void>((resolve) => server.listen(0, resolve));
  servers.push(server);
  return `ws://localhost:${(server.address() as AddressInfo).port}/ws`;
}

function player(url: string) {
  const store = createGameStore();
  const session = createSession(store, url);
  sessions.push(session);
  return { store, session };
}

const zone = (store: GameStore, id: string) => store.getState().game.zones[id].map((c) => c.instanceId);
const rotation = (store: GameStore, id: string) =>
  Object.values(store.getState().game.zones).flat().find((c) => c.instanceId === id)!.rotation;

/** Ann hosts a room with a game in it, and Bob has joined with a game of his own. */
async function room() {
  const url = await start();
  const ann = player(url);
  ann.store.dispatch({ type: "game/load", files });
  ann.session.create();
  await vi.waitFor(() => expect(ann.session.getInfo().code).toBeTruthy());

  const bob = player(url);
  bob.session.join(ann.session.getInfo().code!);
  await vi.waitFor(() => expect(zone(bob.store, "Shared-Deck")).toEqual(["c1", "c2"]));
  return { url, ann, bob };
}

test("a joiner gets the host's game, and the host stays host", async () => {
  const { ann, bob } = await room();
  expect(bob.session.getInfo().hostId).toBe(ann.session.getInfo().selfId);
  expect(bob.store.getSelf()).toBe(bob.session.getInfo().selfId);
  expect(bob.session.getInfo().peers.map((p) => p.number)).toEqual([1, 2]);
});

test("what one player does, the others see, whichever way it goes", async () => {
  const { ann, bob } = await room();
  bob.store.dispatch({ type: "card/rotate", id: "c1", delta: 90 });
  await vi.waitFor(() => expect(rotation(ann.store, "c1")).toBe(90));

  ann.store.dispatch({ type: "card/rotate", id: "c2", delta: 180 });
  await vi.waitFor(() => expect(rotation(bob.store, "c2")).toBe(180));
});

test("the host can reset the game for everyone, and nobody else can", async () => {
  const { ann, bob } = await room();
  bob.store.dispatch({ type: "card/rotate", id: "c1", delta: 90 });
  await vi.waitFor(() => expect(rotation(ann.store, "c1")).toBe(90));

  ann.store.dispatch({ type: "game/reset" });
  await vi.waitFor(() => expect(rotation(bob.store, "c1")).toBe(0));

  ann.store.dispatch({ type: "card/rotate", id: "c2", delta: 90 });
  await vi.waitFor(() => expect(rotation(bob.store, "c2")).toBe(90));
  // A guest's reset stays on their own copy; the room's game is untouched.
  bob.store.dispatch({ type: "game/reset" });
  bob.store.dispatch({ type: "card/rotate", id: "c1", delta: 180 });
  await vi.waitFor(() => expect(rotation(ann.store, "c1")).toBe(180));
  expect(rotation(ann.store, "c2")).toBe(90);
});

test("the host's shuffles and new players come out the same for everyone", async () => {
  const { ann, bob } = await room();
  const csv = `id,cardName,cardType\n${Array.from({ length: 20 }, (_, i) => `${i},n,x`).join("\n")}\n`;
  ann.store.dispatch({ type: "game/load", files: {
    cards: [{ name: "c.csv", text: csv }], templates: null,
    setup: JSON.stringify({ SharedZones: [], PlayerZones: [{ RowName: "Player", Zones: [
      { Name: "Deck", CardDisplay: "faceDown", ZoneType: 0 },
    ] }] }),
    scenario: JSON.stringify({ setup: { player: [{ instance: "c", into: "Deck" }] }, start: { player: [{ shuffle: "Deck" }] } }),
  } });
  await vi.waitFor(() => expect(bob.store.getState().game.zones["Deck-1"]).toHaveLength(20));
  expect(bob.store.getState().game.zones).toEqual(ann.store.getState().game.zones);

  ann.store.dispatch({ type: "players/set", players: 2, positions: {} });
  await vi.waitFor(() => expect(bob.store.getState().game.zones["Deck-2"]).toHaveLength(20));
  expect(bob.store.getState().game.zones).toEqual(ann.store.getState().game.zones);
});

test("a card in one player's hand cannot be touched by another", async () => {
  const { ann, bob } = await room();
  ann.store.dispatch({ type: "card/grab", id: "c1", at: { x: 3, y: 4 } });
  await vi.waitFor(() => expect(bob.store.getState().held).toEqual({ "c1": ann.session.getInfo().selfId }));

  bob.store.dispatch({ type: "card/rotate", id: "c1", delta: 90 });
  expect(rotation(bob.store, "c1")).toBe(0);

  ann.store.dispatch({ type: "card/drop", id: "c1", zone: SHARED_AREA, at: { x: 9, y: 9 } });
  await vi.waitFor(() => expect(bob.store.getState().held).toEqual({}));
  expect(bob.store.getState().game.zones[SHARED_AREA]).toMatchObject([{ instanceId: "c1", x: 9, y: 9 }]);
});

test("a copy that has gone wrong is put right by the host", async () => {
  const { bob } = await room();
  // Bob's copy drifts: he lifts a card without telling anyone, then drops it for real.
  const bobId = bob.session.getInfo().selfId;
  bob.store.apply({ type: "card/grab", id: "c1", at: { x: 0, y: 0 } }, bobId);
  expect(zone(bob.store, "Shared-Deck")).toEqual(["c2"]);
  bob.store.dispatch({ type: "card/drop", id: "c1", zone: "Shared-Deck", at: { x: 0, y: 0 } });
  // The host never saw the grab, so it refuses the drop and sends Bob the real game.
  await vi.waitFor(() => expect(zone(bob.store, "Shared-Deck")).toEqual(["c1", "c2"]));
  expect(bob.store.getState().held).toEqual({});
});

test("when the host leaves, the next player takes over and puts down what was in hand", async () => {
  const { ann, bob } = await room();
  ann.store.dispatch({ type: "card/grab", id: "c2", at: { x: 1, y: 1 } });
  await vi.waitFor(() => expect(bob.store.getState().held["c2"]).toBeTruthy());

  const bobId = bob.session.getInfo().selfId;
  ann.session.leave();
  await vi.waitFor(() => expect(bob.session.getInfo().hostId).toBe(bobId));
  expect(bob.session.getInfo().notice).toMatch(/host/);
  expect(bob.store.getState().held).toEqual({});
  expect(ann.session.getInfo().status).toBe("solo");
  // Leaving ends the connection and nothing else.
  expect(zone(ann.store, "Shared-Deck")).toContain("c1");
});

test("a game too big for the room is kept, and the room is left", async () => {
  const url = await start(50);
  const ann = player(url);
  ann.session.create();
  await vi.waitFor(() => expect(ann.session.getInfo().status).toBe("in"));
  ann.store.dispatch({ type: "game/load", files });
  expect(ann.session.getInfo().status).toBe("solo");
  expect(ann.session.getInfo().notice).toMatch(/too big/);
  expect(ann.store.getState().game.cards).toHaveLength(2);
});

test("an unknown code leaves a notice", async () => {
  const url = await start();
  const ann = player(url);
  ann.session.join("ZZZZZ");
  await vi.waitFor(() => expect(ann.session.getInfo().notice).toMatch(/no room/));
});
