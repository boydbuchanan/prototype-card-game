import { loadEnvFile } from "node:process";

/** Where the site is served from. The dev server, the build and `npm start` all agree on it. */
export const BASE = "/";

const DEFAULT_STUN = "stun:stun.l.google.com:19302";

/**
 * Settings come from `.env`, and from the environment, which wins:
 *   STUN_URL     STUN servers peers use to find each other, comma separated, or empty for none
 *   RELAY        on to pass everything through this server instead of peer to peer
 *   PORT         where `npm start` listens
 *   MAX_ROOM_MB  the most game data a room may hold
 * Peers need one way or the other to reach each other, so having neither is an error.
 */
export function loadConfig() {
  try { loadEnvFile(); } catch { /* no .env: the defaults will do */ }
  const env = process.env;

  const stun = (env.STUN_URL ?? DEFAULT_STUN).split(",").map((s) => s.trim()).filter(Boolean);
  const relay = /^(1|true|on|yes)$/i.test(env.RELAY ?? "");
  if (!stun.length && !relay) {
    throw new Error("Rooms need a way to connect: set STUN_URL, or RELAY=on to go through the server.");
  }

  const maxRoomMb = Number(env.MAX_ROOM_MB ?? 10);
  if (!(maxRoomMb > 0)) throw new Error(`MAX_ROOM_MB must be a positive number, not "${env.MAX_ROOM_MB}".`);

  return {
    port: Number(env.PORT ?? 8080),
    stun,
    relay,
    maxRoomBytes: Math.round(maxRoomMb * 1024 * 1024),
  };
}
