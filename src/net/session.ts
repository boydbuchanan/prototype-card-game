import { filesBytes } from "components/Game/files";
import { Action, GameStore, HOST_ONLY, Point, Snapshot, SOLO } from "store/game";
import { createLink, Link } from "net/link";

export interface Peer { id: string; number: number; colour: string }

/** A card a player is carrying, and where it sits from their pointer. */
export interface CarriedCard { id: string; dx: number; dy: number }

/** Where a player's pointer is on the table, and the card in their hand, if any. */
export interface Cursor extends Point { card?: CarriedCard }

export interface RoomInfo {
  status: "solo" | "in";
  code: string | null;
  selfId: string;
  hostId: string | null;
  peers: Peer[];
  /** The most game data a room may hold. */
  maxBytes: number;
  /** Something the player should be told, until they dismiss it. */
  notice: string | null;
}

const SOLO_INFO: RoomInfo = {
  status: "solo", code: null, selfId: SOLO, hostId: null, peers: [], maxBytes: 0, notice: null,
};

/** How often a pointer is reported. A cursor is only a hint, so it need not be exact. */
const CURSOR_MS = 40;

/**
 * What players say to each other. Everyone talks to the host, and the host talks to
 * everyone: the host's copy of the game is the one that is right.
 */
type Message =
  | { t: "hello" }
  | { t: "snapshot"; s: Snapshot }
  | { t: "act"; a: Action; by?: string }
  | { t: "cursor"; c: Cursor; by?: string };

interface ServerMessage {
  type: string;
  id?: string;
  code?: string;
  host?: string;
  peers?: Peer[];
  ice?: string[];
  relay?: boolean;
  maxBytes?: number;
  reason?: string;
  from?: string;
  data?: unknown;
}

export function createSession(store: GameStore, url: string) {
  let info = SOLO_INFO;
  let socket: WebSocket | null = null;
  let link: Link | null = null;
  let linkedTo: string | null = null;
  let cursorTimer: ReturnType<typeof setTimeout> | undefined;
  let cursorToSend: Cursor | undefined;

  const listeners = new Set<() => void>();
  const cursorListeners = new Set<() => void>();
  /** Where everyone's pointer was last seen, ourselves included. */
  const cursors = new Map<string, Cursor>();

  const setInfo = (patch: Partial<RoomInfo>) => {
    info = { ...info, ...patch };
    listeners.forEach((l) => l());
  };
  const cursorsChanged = () => cursorListeners.forEach((l) => l());
  const isHost = () => info.status === "in" && info.hostId === info.selfId;

  const toServer = (message: object) => {
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
  };

  /** To the host; the host says it to everyone but `except`. */
  function say(message: Message, except?: string) {
    if (!link) return;
    const text = JSON.stringify(message);
    if (!isHost()) {
      if (info.hostId) link.send(info.hostId, text);
      return;
    }
    info.peers.forEach((p) => { if (p.id !== info.selfId && p.id !== except) link!.send(p.id, text); });
  }

  const sendSnapshot = (to: string) =>
    link?.send(to, JSON.stringify({ t: "snapshot", s: store.snapshot() } satisfies Message));

  function onData(from: string, text: string) {
    try {
      handle(from, JSON.parse(text) as Message);
    } catch (err) {
      console.error("Ignored a message from the room:", err);
    }
  }

  function handle(from: string, m: Message) {
    if (m.t === "hello") {
      if (isHost()) sendSnapshot(from);
    } else if (m.t === "snapshot") {
      if (from !== info.hostId) return;
      store.restore(m.s);
      cursors.forEach((_, id) => { if (id !== info.selfId) cursors.delete(id); });
      cursorsChanged();
    } else if (m.t === "act") {
      if (isHost()) {
        if (HOST_ONLY.includes(m.a.type)) return;
        if (store.apply(m.a, from)) say({ t: "act", a: m.a, by: from }, from);
        // The host did not accept it, so that player's copy has gone wrong.
        else sendSnapshot(from);
      } else if (from === info.hostId && m.by) {
        store.apply(m.a, m.by);
      }
    } else if (m.t === "cursor") {
      if (isHost()) {
        cursors.set(from, m.c);
        say({ t: "cursor", c: m.c, by: from }, from);
      } else if (from === info.hostId && m.by) {
        cursors.set(m.by, m.c);
      }
      cursorsChanged();
    }
  }

  /** A card held by someone who has gone is put down where they had it. */
  function releaseHeldBy(player: string) {
    Object.entries(store.getState().held).forEach(([id, by]) => {
      if (by !== player) return;
      const c = cursors.get(player);
      const at = c?.card?.id === id ? { x: c.x + c.card.dx, y: c.y + c.card.dy } : undefined;
      store.dispatch({ type: "card/release", id, at });
    });
  }

  function onRoster(host: string, peers: Peer[]) {
    const wasHost = info.hostId;
    const gone = info.peers.filter((p) => !peers.some((q) => q.id === p.id));
    setInfo({ hostId: host, peers });
    gone.forEach((p) => cursors.delete(p.id));

    if (host === info.selfId) {
      gone.forEach((p) => releaseHeldBy(p.id));
      if (wasHost && wasHost !== host) setInfo({ notice: "You are now the host." });
    }
    if (host !== linkedTo) {
      linkedTo = host;
      link?.close();
      // Whoever is host, the others reach out to them; they only wait.
      if (host !== info.selfId) link?.connect(host);
    }
    cursorsChanged();
  }

  function onServer(m: ServerMessage) {
    if (m.type === "joined") {
      store.setSelf(m.id!);
      link = createLink({ relay: !!m.relay, ice: m.ice ?? [] }, {
        toServer,
        onData,
        onOpen: (peer) => {
          if (peer === info.hostId && !isHost()) link?.send(peer, JSON.stringify({ t: "hello" } satisfies Message));
        },
      });
      setInfo({ status: "in", code: m.code!, selfId: m.id!, maxBytes: m.maxBytes ?? 0, notice: null });
    } else if (m.type === "roster") {
      onRoster(m.host!, m.peers ?? []);
    } else if (m.type === "error") {
      leave(m.reason === "not-found" ? "There is no room with that code." : "Could not join the room.");
    } else {
      link?.receive(m);
    }
  }

  /** Ends the connection and nothing else: the game stays as it is. */
  function leave(notice: string | null = null) {
    const ours = socket;
    socket = null;
    ours?.close();
    link?.close();
    link = null;
    linkedTo = null;
    clearTimeout(cursorTimer);
    cursorTimer = undefined;

    // Nobody is left to finish what they had in hand.
    Object.keys(store.getState().held).forEach((id) => store.apply({ type: "card/release", id }, store.getSelf()));
    store.setSelf(SOLO);
    cursors.clear();
    cursorsChanged();
    setInfo({ ...SOLO_INFO, notice });
  }

  function open(first: object) {
    if (socket) return;
    const ours = new WebSocket(url);
    socket = ours;
    ours.onopen = () => ours.send(JSON.stringify(first));
    ours.onmessage = (e) => onServer(JSON.parse(String(e.data)) as ServerMessage);
    ours.onclose = () => {
      if (socket !== ours) return;
      leave(info.status === "in"
        ? "Lost the connection to the room. You keep your game."
        : "Could not reach the room server.");
    };
  }

  // What this player does goes to the room. Files are the one thing that can be too big.
  store.onAction((action) => {
    if (info.status !== "in") return;
    const hostOnly = HOST_ONLY.includes(action.type);
    if (hostOnly && !isHost()) return;
    if (hostOnly && filesBytes(store.getState().game.files) > info.maxBytes) {
      const mb = Math.round(info.maxBytes / (1024 * 1024));
      leave(`That game is too big to share (the limit is ${mb} MB), so you have left the room. You keep your game.`);
      return;
    }
    say({ t: "act", a: action, by: info.selfId });
  });

  return {
    getInfo: () => info,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },

    cursors: cursors as ReadonlyMap<string, Cursor>,
    subscribeCursors(listener: () => void) {
      cursorListeners.add(listener);
      return () => { cursorListeners.delete(listener); };
    },
    setCursor(cursor: Cursor) {
      cursors.set(info.selfId, cursor);
      cursorsChanged();
      if (info.status !== "in") return;
      cursorToSend = cursor;
      cursorTimer ??= setTimeout(() => {
        cursorTimer = undefined;
        if (cursorToSend) say({ t: "cursor", c: cursorToSend });
        cursorToSend = undefined;
      }, CURSOR_MS);
    },

    create: () => open({ type: "create" }),
    join: (code: string) => open({ type: "join", code: code.trim() }),
    leave: () => leave(),
    setProfile: (profile: { number?: number; colour?: string }) => toServer({ type: "profile", ...profile }),
    dismissNotice: () => setInfo({ notice: null }),
  };
}

export type Session = ReturnType<typeof createSession>;
