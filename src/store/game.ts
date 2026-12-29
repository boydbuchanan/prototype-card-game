import { TableShape } from "enums";
import {
  Board, BoardCard, CardData, CardTemplates, GameSetup, Scenario, Zones,
} from "types";
import { GameFiles, NO_FILES, readDecks, TextFile } from "components/Game/files";
import {
  clampPlayers, deal, emptyZones, fromBoard, reconcileZones, seeded, SHARED_AREA, shuffle, zoneIds,
} from "components/Game/scenario";
import {
  convertSize, DEFAULT_UNIT, defaultTableSize, RealUnit, roundSize, TableSize,
} from "components/Game/units";

export interface Point { x: number; y: number }

/** The table belongs to the room, not to the game: loading a game leaves it alone. */
export interface TableSettings {
  shape: TableShape;
  /** Places to sit and look from. Never fewer than the players: see `seatCount`. */
  seats: number;
  unit: RealUnit;
  /** Off, the size comes from the chart for the shape: see `sizeFor`. */
  custom: boolean;
  /** The designer's own size, in `unit`. Used only while `custom`. */
  size: TableSize;
  /**
   * The chart size stepped to by hand: the one for this many seats. Null, as it is
   * again whenever the seats change, follows the seats.
   */
  sizeFor: number | null;
}

/** Every player has a seat, whatever the table was set to. */
export const seatCount = (table: TableSettings, players: number) => Math.max(table.seats, players);

export function tableSize(table: TableSettings, seats: number): TableSize {
  return table.custom ? table.size : defaultTableSize(table.shape, table.sizeFor ?? seats, table.unit);
}

/** The game as it is being played: its files, and everything made from them. */
export interface Game {
  files: GameFiles;
  setup: GameSetup;
  templates: CardTemplates | null;
  scenario: Scenario | null;
  /** The definitions of every deck. What is on the table is in `zones`. */
  cards: CardData[];
  /** How many are playing. The scenario says at the start; the room may change it. */
  players: number;
  /** Zone id to its cards in order. Every card is in exactly one. */
  zones: Zones;
  /** Instances made so far, so each new one gets its own id. */
  serial: number;
}

export interface State {
  game: Game;
  table: TableSettings;
  /** Cards someone has picked up, by who. They sit in the shared area meanwhile. */
  held: Record<string, string>;
  /** This player's own view. Never shared. */
  local: { viewSeat: number; setupOpen: boolean; clickToTurn: boolean };
}

/** What a joiner needs to be where everyone else is. */
export interface Snapshot {
  files: GameFiles;
  zones: Zones;
  players: number;
  serial: number;
  table: TableSettings;
  held: Record<string, string>;
}

/** Fixes the shuffles of an action that deals. Filled in by `dispatch`. */
interface Seeded { seed?: number }

export type Action =
  | ({ type: "game/load"; files: GameFiles } & Seeded)
  /** Card files replace the deck of the same name; other files replace their own kind. */
  | ({ type: "game/upload"; files: Partial<GameFiles> } & Seeded)
  /** Starts the loaded scenario again. */
  | ({ type: "game/reset" } & Seeded)
  /** Puts a saved board on the table. */
  | { type: "board/load"; text: string }
  | { type: "card/rotate"; id: string; delta: number }
  | { type: "card/resetRotation"; id: string }
  | { type: "card/flip"; id: string }
  | { type: "card/nudge"; id: string; direction: -1 | 1 }
  | { type: "card/grab"; id: string; at: Point }
  | { type: "card/drop"; id: string; zone: string; before?: string; at: Point }
  /** Puts a card down where it is, whoever holds it: for a holder who has gone. */
  | { type: "card/release"; id: string; at?: Point }
  | { type: "zone/reorder"; zone: string; ids: string[] }
  | ({ type: "players/set"; players: number; positions: Record<string, Point> } & Seeded)
  | { type: "seats/set"; seats: number }
  | { type: "table/change"; change: Partial<TableSettings> }
  | { type: "local/viewSeat"; seat: number }
  | { type: "local/setupOpen"; open: boolean }
  /** Whether left and right clicks turn a card. */
  | { type: "local/clickToTurn"; on: boolean };

/**
 * Only the host may bring in files, start over, say how many play and sit, or put down
 * a card for someone who has left.
 */
export const HOST_ONLY: Action["type"][] = [
  "game/load", "game/upload", "game/reset", "board/load", "players/set", "seats/set", "card/release",
];

const SEEDED: Action["type"][] = ["game/load", "game/upload", "game/reset", "players/set"];

/** Changes this player's own view; never travels. */
export const isLocal = (action: Action) => action.type.startsWith("local/");

/** A new random order for a zone's cards. */
export const shuffled = (cards: BoardCard[]): string[] => shuffle(cards).map((c) => c.instanceId);

const EMPTY_SETUP: GameSetup = { SharedZones: [], PlayerZones: [] };

/** Throws on invalid JSON. Anything that parses is taken as it is. */
function parseJson<T>(text: string | null): T | null {
  return text === null ? null : (JSON.parse(text) as T);
}

/** What the files define, before anything is on the table. */
function readGame(files: GameFiles) {
  return {
    files,
    setup: parseJson<GameSetup>(files.setup) ?? EMPTY_SETUP,
    scenario: parseJson<Scenario>(files.scenario),
    templates: parseJson<CardTemplates>(files.templates),
    cards: readDecks(files.cards),
  };
}

const seatsFrom = (first: number, last: number) =>
  Array.from({ length: Math.max(0, last - first + 1) }, (_, i) => first + i);

/** The scenario carried out from the start, for `wanted` players or as many as it says. */
function startGame(files: GameFiles, wanted: number | undefined, seed: number): Game {
  const read = readGame(files);
  const players = clampPlayers(read.setup, wanted ?? read.scenario?.players);
  const table = { zones: emptyZones(read.setup, players), serial: 0 };
  return { ...read, players, ...deal(read, table, seatsFrom(1, players), true, seeded(seed)) };
}

/** Uploaded decks take the place of those of the same name. */
function mergeDecks(have: TextFile[], brought: TextFile[]): TextFile[] {
  const byName = new Map([...have, ...brought].map((f) => [f.name, f]));
  return Array.from(byName.values());
}

const initialTable = (): TableSettings => ({
  shape: TableShape.Rectangle,
  seats: 0,
  unit: DEFAULT_UNIT,
  custom: false,
  size: defaultTableSize(TableShape.Rectangle, 1, DEFAULT_UNIT),
  sizeFor: null,
});

/** Where the browser keeps the setting between visits. */
const CLICK_TO_TURN = "cardgame.clickToTurn";

/** Storage can be missing or refused; the setting then just lasts for the visit. */
function recall(key: string): string | null {
  try { return window.localStorage.getItem(key); } catch { return null; }
}
function remember(key: string, value: string) {
  try { window.localStorage.setItem(key, value); } catch { /* see recall */ }
}

const initialState = (): State => ({
  game: startGame(NO_FILES, undefined, 0),
  table: initialTable(),
  held: {},
  local: { viewSeat: 0, setupOpen: false, clickToTurn: recall(CLICK_TO_TURN) === "true" },
});

/** Where a card is, in its zone's array. */
function locate(zones: Zones, id: string): { zone: string; at: number } | null {
  for (const zone of Object.keys(zones)) {
    const at = zones[zone].findIndex((c) => c.instanceId === id);
    if (at !== -1) return { zone, at };
  }
  return null;
}

const withZones = (state: State, zones: Zones, held = state.held): State => ({
  ...state, held, game: { ...state.game, zones },
});

/** A card that someone else is holding answers only to them. */
const mayTouch = (state: State, id: string, by: string) => !state.held[id] || state.held[id] === by;

function editCard(state: State, id: string, by: string, edit: (c: BoardCard) => BoardCard): State {
  const found = locate(state.game.zones, id);
  if (!found || !mayTouch(state, id, by)) return state;
  const list = state.game.zones[found.zone].slice();
  list[found.at] = edit(list[found.at]);
  return withZones(state, { ...state.game.zones, [found.zone]: list });
}

/** Takes the card out of whichever zone holds it, and puts it in `zone`. */
function place(state: State, id: string, zone: string, before: string | undefined, at: Point | undefined): State {
  const zones = state.game.zones;
  const found = locate(zones, id);
  if (!found) return state;
  const target = zones[zone] ? zone : SHARED_AREA;

  const { x, y, ...card } = zones[found.zone][found.at];
  const next: Zones = { ...zones, [found.zone]: zones[found.zone].filter((c) => c.instanceId !== id) };
  const list = next[target].slice();
  if (target === SHARED_AREA) {
    // Wherever the card was left, the last to land is on top.
    list.push({ ...card, x: at?.x ?? x ?? 0, y: at?.y ?? y ?? 0 });
  } else {
    const index = before === undefined ? -1 : list.findIndex((c) => c.instanceId === before);
    list.splice(index === -1 ? list.length : index, 0, card);
  }
  next[target] = list;

  const held = { ...state.held };
  delete held[id];
  return withZones(state, next, held);
}

export function reduce(state: State, action: Action, by: string): State {
  switch (action.type) {
    case "game/load":
      return { ...state, game: startGame(action.files, undefined, action.seed ?? 0), held: {} };

    case "game/upload": {
      const { game } = state;
      const files = {
        ...game.files, ...action.files,
        cards: mergeDecks(game.files.cards, action.files.cards ?? []),
      };
      // New looks leave the table as it is; anything else deals it again.
      if (Object.keys(action.files).join() === "templates") {
        return { ...state, game: { ...game, files, templates: parseJson<CardTemplates>(files.templates) } };
      }
      // A new scenario says how many play; otherwise the room's count stands.
      const players = action.files.scenario === undefined ? game.players : undefined;
      return { ...state, game: startGame(files, players, action.seed ?? 0), held: {} };
    }

    case "game/reset":
      return { ...state, game: startGame(state.game.files, state.game.players, action.seed ?? 0), held: {} };

    case "board/load": {
      const board = JSON.parse(action.text) as Board;
      const players = clampPlayers(state.game.setup, board.players);
      const dealt = fromBoard(state.game, board, players, state.game.serial);
      return { ...state, game: { ...state.game, players, ...dealt }, held: {} };
    }

    case "card/rotate":
      return editCard(state, action.id, by, (c) => ({ ...c, rotation: c.rotation + action.delta }));
    case "card/resetRotation":
      return editCard(state, action.id, by, (c) => ({ ...c, rotation: 0 }));
    case "card/flip":
      return editCard(state, action.id, by, (c) => ({ ...c, faceUp: !c.faceUp }));

    case "card/nudge": {
      const found = locate(state.game.zones, action.id);
      if (!found || !mayTouch(state, action.id, by)) return state;
      const list = state.game.zones[found.zone];
      const to = Math.max(0, Math.min(list.length - 1, found.at + action.direction));
      if (to === found.at) return state;
      const next = list.slice();
      next.splice(to, 0, ...next.splice(found.at, 1));
      return withZones(state, { ...state.game.zones, [found.zone]: next });
    }

    case "card/grab": {
      if (state.held[action.id]) return state;
      const found = locate(state.game.zones, action.id);
      if (!found) return state;
      const lifted = place(state, action.id, SHARED_AREA, undefined, action.at);
      return { ...lifted, held: { ...lifted.held, [action.id]: by } };
    }

    case "card/drop":
      if (state.held[action.id] !== by) return state;
      return place(state, action.id, action.zone, action.before, action.at);

    case "card/release":
      return state.held[action.id] ? place(state, action.id, SHARED_AREA, undefined, action.at) : state;

    case "zone/reorder": {
      const list = state.game.zones[action.zone];
      if (!list) return state;
      const byId = new Map(list.map((c) => [c.instanceId, c]));
      const ordered = action.ids.flatMap((id) => byId.get(id) ?? []);
      const rest = list.filter((c) => !action.ids.includes(c.instanceId));
      return withZones(state, { ...state.game.zones, [action.zone]: [...ordered, ...rest] });
    }

    case "players/set": {
      const { game } = state;
      const players = clampPlayers(game.setup, action.players);
      if (players === game.players) return state;
      const fitted = {
        zones: reconcileZones(game.zones, zoneIds(game.setup, players), action.positions),
        serial: game.serial,
      };
      // Anyone new is set up as the others were, and play goes on.
      const dealt = deal(game, fitted, seatsFrom(game.players + 1, players), false, seeded(action.seed ?? 0));
      // A player who brings a new seat resizes the table, as adding the seat would.
      const reseated = seatCount(state.table, players) !== seatCount(state.table, game.players);
      const table = reseated ? { ...state.table, sizeFor: null } : state.table;
      return { ...state, table, game: { ...game, players, ...dealt } };
    }

    case "seats/set": {
      const seats = Math.max(0, Math.round(action.seats));
      if (seats === state.table.seats) return state;
      return { ...state, table: { ...state.table, seats, sizeFor: null } };
    }

    case "table/change": {
      const { table, game } = state;
      const next = { ...table, ...action.change };
      const seats = seatCount(table, game.players);
      if (action.change.size) {
        // Typing a size implies the override, and keeps what was typed.
        next.size = roundSize(action.change.size);
        next.custom = true;
      } else if (action.change.unit && action.change.unit !== table.unit) {
        // Switching unit restates the same table; the physical size never changes.
        next.size = convertSize(tableSize(table, seats), table.unit, action.change.unit);
      } else if (action.change.custom && !table.custom) {
        // Turning the override on starts from the table as it is.
        next.size = tableSize(table, seats);
      }
      const same = next.shape === table.shape && next.unit === table.unit && next.custom === table.custom
        && next.sizeFor === table.sizeFor
        && next.size.width === table.size.width && next.size.height === table.size.height;
      return same ? state : { ...state, table: next };
    }

    case "local/viewSeat":
      return state.local.viewSeat === action.seat ? state : { ...state, local: { ...state.local, viewSeat: action.seat } };
    case "local/setupOpen":
      return state.local.setupOpen === action.open ? state : { ...state, local: { ...state.local, setupOpen: action.open } };
    case "local/clickToTurn":
      return state.local.clickToTurn === action.on ? state : { ...state, local: { ...state.local, clickToTurn: action.on } };
  }
}

/** Who this player is until they are in a room. */
export const SOLO = "solo";

export function createGameStore() {
  let state = initialState();
  let self = SOLO;
  const listeners = new Set<() => void>();
  const sharers = new Set<(action: Action) => void>();

  /** Runs an action as `by`. Says whether anything changed. Throws, changing nothing, on bad input. */
  function apply(action: Action, by: string): boolean {
    const next = reduce(state, action, by);
    if (next === state) return false;
    state = next;
    listeners.forEach((l) => l());
    return true;
  }

  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },

    /** This player did something. The one way local input changes the game. */
    dispatch(action: Action): void {
      if (SEEDED.includes(action.type)) {
        action = { seed: Math.floor(Math.random() * 2 ** 32), ...action } as Action;
      }
      if (action.type === "local/clickToTurn") remember(CLICK_TO_TURN, String(action.on));
      if (apply(action, self) && !isLocal(action)) sharers.forEach((s) => s(action));
    },
    /** Someone else did something, and it has been told to us. Not passed on by this store. */
    apply,
    /** Hears of every change this player makes, so a room can pass it on. */
    onAction(listener: (action: Action) => void) {
      sharers.add(listener);
      return () => { sharers.delete(listener); };
    },

    getSelf: () => self,
    setSelf(id: string) { self = id; },

    snapshot(): Snapshot {
      const { game, table, held } = state;
      const { files, zones, players, serial } = game;
      return { files, zones, players, serial, table, held };
    },
    /** Becomes the game another player is in. Keeps this player's own view. */
    restore(snapshot: Snapshot) {
      const { files, zones, players, serial } = snapshot;
      state = {
        ...state, table: snapshot.table, held: snapshot.held,
        game: { ...readGame(files), players, zones, serial },
      };
      listeners.forEach((l) => l());
    },
  };
}

export type GameStore = ReturnType<typeof createGameStore>;
