import { afterEach, expect, test } from "vitest";
import http from "node:http";
import { AddressInfo } from "node:net";
import { WebSocket } from "ws";
import { attachRooms } from "./rooms.js";
import { loadConfig } from "./config.js";

const servers: http.Server[] = [];
afterEach(() => { servers.splice(0).forEach((s) => s.closeAllConnections() ?? s.close()); });

async function start(relay = false) {
  const server = http.createServer();
  attachRooms(server, { port: 0, stun: ["stun:example.test"], relay, maxRoomBytes: 1024 * 1024 });
  await new Promise<void>((resolve) => server.listen(0, resolve));
  servers.push(server);
  return `ws://localhost:${(server.address() as AddressInfo).port}/ws`;
}

/** A player with a queue of what the server has said. */
async function player(url: string) {
  const ws = new WebSocket(url);
  const inbox: any[] = [];
  const waiting: ((m: any) => void)[] = [];
  const log: string[] = [];
  ws.on("message", (raw) => {
    const m = JSON.parse(raw.toString());
    log.push(m.type);
    const next = waiting.shift();
    if (next) next(m); else inbox.push(m);
  });
  await new Promise((resolve) => ws.on("open", resolve));
  return {
    ws,
    /** How many messages of a type have arrived so far, taken or not. */
    heard: (type: string) => log.filter((t) => t === type).length,
    send: (m: object) => ws.send(JSON.stringify(m)),
    next: (type: string): Promise<any> => new Promise((resolve) => {
      const take = (m: any) => (m.type === type ? resolve(m) : waiting.push(take));
      const queued = inbox.findIndex((m) => m.type === type);
      if (queued !== -1) resolve(inbox.splice(queued, 1)[0]); else waiting.push(take);
    }),
  };
}

test("a room is created, joined by its code, and handed on when the host leaves", async () => {
  const url = await start();
  const ann = await player(url);
  ann.send({ type: "create" });
  const made = await ann.next("joined");
  expect(made).toMatchObject({ relay: false, ice: ["stun:example.test"] });
  expect(made.code).toMatch(/^[A-Z0-9]{5}$/);

  const bob = await player(url);
  bob.send({ type: "join", code: made.code.toLowerCase() });
  const joined = await bob.next("joined");
  const roster = await bob.next("roster");
  expect(roster.host).toBe(made.id);
  expect(roster.peers.map((p: any) => p.number)).toEqual([1, 2]);
  expect(joined.id).not.toBe(made.id);

  ann.ws.close();
  expect((await bob.next("roster")).host).toBe(joined.id);
});

test("an unknown code is refused, and a profile change reaches everyone", async () => {
  const url = await start();
  const stranger = await player(url);
  stranger.send({ type: "join", code: "NOPE1" });
  expect(await stranger.next("error")).toMatchObject({ reason: "not-found" });

  const ann = await player(url);
  ann.send({ type: "create" });
  const { id } = await ann.next("joined");
  await ann.next("roster");
  ann.send({ type: "profile", number: 7, colour: "#00ff00" });
  const roster = await ann.next("roster");
  expect(roster.peers.find((p: any) => p.id === id)).toMatchObject({ number: 7, colour: "#00ff00" });
  ann.send({ type: "profile", colour: "red" });
  expect((await ann.next("roster")).peers[0].colour).toBe("#00ff00");
});

test("signals are always passed along, relayed data only when relaying", async () => {
  for (const relay of [false, true]) {
    const url = await start(relay);
    const ann = await player(url);
    ann.send({ type: "create" });
    const made = await ann.next("joined");
    const bob = await player(url);
    bob.send({ type: "join", code: made.code });
    const joined = await bob.next("joined");

    bob.send({ type: "signal", to: made.id, data: { n: 1 } });
    expect(await ann.next("signal")).toMatchObject({ from: joined.id, data: { n: 1 } });

    bob.send({ type: "relay", to: made.id, data: "hi" });
    bob.send({ type: "signal", to: made.id, data: { n: 2 } });
    // Order is kept, so by the time the second signal is here a relay would have been too.
    const second = await ann.next("signal");
    expect(second.data).toEqual({ n: 2 });
    expect(ann.heard("relay")).toBe(relay ? 1 : 0);
  }
});

test("rooms need a way to connect", () => {
  const keep = { ...process.env };
  process.env.STUN_URL = "";
  process.env.RELAY = "off";
  expect(() => loadConfig()).toThrow(/STUN_URL/);
  process.env.RELAY = "on";
  expect(loadConfig()).toMatchObject({ stun: [], relay: true });
  process.env = keep;
});
