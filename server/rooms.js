import { randomBytes } from "node:crypto";
import { WebSocketServer } from "ws";

/** No 0/O or 1/I, so a code read out loud survives. */
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 5;
const COLOURS = ["#e6194b", "#3cb44b", "#4363d8", "#f58231", "#911eb4", "#42d4f4", "#f032e6", "#bfa100"];
const PING_MS = 30_000;

const newCode = (rooms) => {
  for (;;) {
    const code = Array.from(randomBytes(CODE_LENGTH), (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join("");
    if (!rooms.has(code)) return code;
  }
};

/**
 * Rooms: who is in each, and who is host. The server never reads the game. Peers send each
 * other `signal` messages to set up a direct link, or, with `relay` on, `relay` messages
 * that this server forwards untouched.
 *
 * Client to server:  create | join {code} | profile {number?, colour?}
 *                    | signal {to, data} | relay {to, data}
 * Server to client:  joined {id, code, ice, relay, maxBytes} | error {reason}
 *                    | roster {host, peers} | signal {from, data} | relay {from, data}
 */
export function attachRooms(httpServer, config) {
  const rooms = new Map(); // code -> { code, host, members: Map<id, member> }
  const wss = new WebSocketServer({ noServer: true, maxPayload: config.maxRoomBytes * 2 });

  httpServer.on("upgrade", (req, socket, head) => {
    // Anything else on this server (the dev server's own socket) is not ours.
    if (!new URL(req.url, "http://localhost").pathname.endsWith("/ws")) return;
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit("connection", ws));
  });

  const send = (ws, message) => ws.readyState === ws.OPEN && ws.send(JSON.stringify(message));

  const announce = (room) => {
    const peers = [...room.members.values()].map(({ id, number, colour }) => ({ id, number, colour }));
    room.members.forEach((m) => send(m.ws, { type: "roster", host: room.host, peers }));
  };

  const enter = (ws, room) => {
    const taken = new Set([...room.members.values()].map((m) => m.number));
    let number = 1;
    while (taken.has(number)) number++;
    const id = randomBytes(6).toString("hex");
    const member = { id, ws, room, number, colour: COLOURS[(number - 1) % COLOURS.length] };
    room.members.set(id, member);
    if (!room.host) room.host = id;
    send(ws, {
      type: "joined", id, code: room.code,
      ice: config.stun, relay: config.relay, maxBytes: config.maxRoomBytes,
    });
    announce(room);
    return member;
  };

  const leave = (member) => {
    const { room } = member;
    room.members.delete(member.id);
    if (!room.members.size) return rooms.delete(room.code);
    // Map order is arrival order, so the longest-standing player takes over.
    if (room.host === member.id) room.host = room.members.keys().next().value;
    announce(room);
  };

  wss.on("connection", (ws) => {
    let member = null;
    ws.isAlive = true;
    ws.on("pong", () => { ws.isAlive = true; });

    ws.on("message", (raw) => {
      let msg;
      try { msg = JSON.parse(raw.toString()); } catch { return; }

      if (!member) {
        if (msg.type === "create") {
          const room = { code: newCode(rooms), host: null, members: new Map() };
          rooms.set(room.code, room);
          member = enter(ws, room);
        } else if (msg.type === "join") {
          const room = rooms.get(String(msg.code ?? "").toUpperCase());
          if (room) member = enter(ws, room);
          else send(ws, { type: "error", reason: "not-found" });
        }
        return;
      }

      const target = () => member.room.members.get(msg.to);
      if (msg.type === "profile") {
        const number = Math.floor(Number(msg.number));
        if (number >= 1 && number < 1000) member.number = number;
        if (/^#[0-9a-f]{6}$/i.test(msg.colour ?? "")) member.colour = msg.colour;
        announce(member.room);
      } else if (msg.type === "signal") {
        const to = target();
        if (to) send(to.ws, { type: "signal", from: member.id, data: msg.data });
      } else if (msg.type === "relay" && config.relay) {
        const to = target();
        if (to) send(to.ws, { type: "relay", from: member.id, data: msg.data });
      }
    });

    ws.on("close", () => member && leave(member));
    ws.on("error", () => ws.terminate());
  });

  // A connection that vanished without a goodbye would keep its seat for ever.
  const sweep = setInterval(() => {
    wss.clients.forEach((ws) => {
      if (!ws.isAlive) return ws.terminate();
      ws.isAlive = false;
      ws.ping();
    });
  }, PING_MS);
  wss.on("close", () => clearInterval(sweep));
  httpServer.on("close", () => wss.close());

  return wss;
}
