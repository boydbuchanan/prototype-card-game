import { Board, BoardCard, CardData, GameSetup, RowSetup, Scenario, Step, Zones } from "types";
import { CardFace, CardZoneType, Position } from "enums";

/**
 * The built-in zone covering the whole canvas. Cards sit anywhere in it at `x`/`y`.
 * It always exists, whatever the setup says.
 */
export const SHARED_AREA = "SharedArea";

/**
 * Zone ids are asymmetric by construction: shared zones are namespaced by their row,
 * player zones by their player number. Everything else in the app addresses zones by
 * the id these produce — and every one of them comes from `zoneRows` below, so there
 * is exactly one place where the naming rule lives.
 */
export function sharedZoneId(rowName: string, zoneName: string) {
  return `${rowName}-${zoneName}`;
}

/** Floating zones are screen-fixed and shared, so they need no row or player namespace. */
export function floatingZoneId(zoneName: string) {
  return `Floating-${zoneName}`;
}
export function playerZoneId(zoneName: string, player: number) {
  return `${zoneName}-${player}`;
}

export type ZoneScope = "shared" | "floating" | "player";

export interface ZoneInfo {
  id: string;
  /** Authored zone name, used as the zone's label. */
  name: string;
  scope: ZoneScope;
  /** 1-based seat number for player zones, undefined otherwise. */
  player?: number;
  type: CardZoneType;
  display: CardFace;
  textPosition: Position;
}

export interface ZoneRow {
  rowName: string;
  zones: ZoneInfo[];
  onTable: boolean;
}

function zoneIdFor(scope: ZoneScope, rowName: string, zoneName: string, player?: number) {
  if (scope === "floating") return floatingZoneId(zoneName);
  if (scope === "player") return playerZoneId(zoneName, player ?? 1);
  return sharedZoneId(rowName, zoneName);
}

function rowsFor(game: GameSetup, scope: ZoneScope): RowSetup[] {
  if (scope === "shared") return game.SharedZones ?? [];
  if (scope === "floating") return game.FloatingZones ?? [];
  return game.PlayerZones ?? [];
}

/**
 * The zones of one scope, grouped into the rows they were authored in. Player
 * zones are stamped for a single seat, since the same authored rows are repeated
 * at every seat. This is the only function that mints a zone id.
 */
export function zoneRows(game: GameSetup, scope: ZoneScope, player?: number): ZoneRow[] {
  return rowsFor(game, scope).map((row) => ({
    rowName: row.RowName,
    onTable: row.OnTable ?? true,
    zones: (row.Zones ?? []).map((z) => ({
      id: zoneIdFor(scope, row.RowName, z.Name, player),
      name: z.Name,
      scope,
      player: scope === "player" ? player : undefined,
      type: z.ZoneType,
      display: z.CardDisplay,
      textPosition: z.TextPosition ?? Position.Left,
    })),
  }));
}

/** The player count the game allows that is nearest to `wanted`; the fewest if unsaid. */
export function clampPlayers(game: GameSetup, wanted?: number): number {
  const min = Math.max(1, game.MinPlayers ?? 1);
  const max = Math.max(min, game.MaxPlayers ?? Infinity);
  return Math.min(max, Math.max(min, Math.round(wanted ?? min)));
}

/** Every zone id a board holds: the authored zones, then the shared area. */
export function zoneIds(game: GameSetup, players: number): string[] {
  return [...listZones(game, players).map((z) => z.id), SHARED_AREA];
}

/** Every zone the setup renders for `players` players, in render order. */
export function listZones(game: GameSetup, players: number): ZoneInfo[] {
  const zones: ZoneInfo[] = [];
  const push = (rows: ZoneRow[]) => rows.forEach((r) => zones.push(...r.zones));

  push(zoneRows(game, "shared"));
  push(zoneRows(game, "floating"));
  for (let p = 1; p <= players; p++) push(zoneRows(game, "player", p));
  return zones;
}

export function emptyZones(game: GameSetup, players: number): Zones {
  return Object.fromEntries(zoneIds(game, players).map((id) => [id, []]));
}

/**
 * The zone a step means. "Deck" is a zone by name; "Market1.Deck" picks the row, and
 * "Shared.Deck" or "Player.Hand" the kind. A player's steps look at that player's own
 * zones first. "SharedArea" is the canvas itself.
 */
export function findZone(
  game: GameSetup, ref: string, player?: number
): { id: string; display?: CardFace } | null {
  if (ref === SHARED_AREA) return { id: SHARED_AREA };
  const dot = ref.indexOf(".");
  const where = dot < 0 ? undefined : ref.slice(0, dot);
  const name = dot < 0 ? ref : ref.slice(dot + 1);
  const scopes: ZoneScope[] = player ? ["player", "shared", "floating"] : ["shared", "floating"];
  for (const scope of scopes) {
    const kind = scope === "player" ? "Player" : "Shared";
    for (const row of zoneRows(game, scope, player)) {
      if (where && where !== row.rowName && where !== kind) continue;
      const zone = row.zones.find((z) => z.name === name);
      if (zone) return zone;
    }
  }
  return null;
}

function faceUpFor(display?: CardFace) {
  return display !== CardFace.FaceDown;
}

/** A repeatable random source, so everyone in a room deals the same cards. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A new order. Fisher–Yates, so every ordering is equally likely. */
export function shuffle<T>(list: T[], random: () => number = Math.random): T[] {
  const next = list.slice();
  for (let i = next.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [next[i], next[j]] = [next[j], next[i]];
  }
  return next;
}

/** What a scenario works from: the zones, the steps and the card definitions. */
export interface Source {
  setup: GameSetup;
  scenario: Scenario | null;
  cards: CardData[];
}

/** A table being dealt. `serial` counts the instances made, to give each its own id. */
export interface Deal {
  zones: Zones;
  serial: number;
}

/** A step that names a zone or deck that isn't there does nothing, and says so. */
function runStep(source: Source, deal: Deal, step: Step, random: () => number, player?: number): void {
  const skip = (what: string) => console.warn(`Scenario step ${JSON.stringify(step)} skipped: no ${what}.`);
  const find = (ref: string) => {
    const zone = findZone(source.setup, ref, player);
    if (!zone || !deal.zones[zone.id]) { skip(`zone "${ref}"`); return null; }
    return zone;
  };
  /** A card arriving in a zone takes the zone's face; on the canvas it starts in the middle. */
  const arriving = (
    { x, y, ...card }: BoardCard, to: { id: string; display?: CardFace }
  ): BoardCard => ({
    ...card,
    faceUp: faceUpFor(to.display),
    ...(to.id === SHARED_AREA && { x: 0, y: 0 }),
  });

  if ("instance" in step) {
    const into = find(step.into);
    const deck = source.cards.filter((c) => c.deck === step.instance);
    if (!deck.length) return skip(`deck "${step.instance}"`);
    if (!into) return;
    deal.zones[into.id] = [
      ...deal.zones[into.id],
      ...deck.map((c) => arriving(
        { instanceId: `c${++deal.serial}`, card: c.key, rotation: 0, faceUp: true }, into
      )),
    ];
  } else if ("shuffle" in step) {
    const zone = find(step.shuffle);
    if (zone) deal.zones[zone.id] = shuffle(deal.zones[zone.id], random);
  } else if ("move" in step) {
    const from = find(step.from);
    const to = find(step.to);
    if (!from || !to || from.id === to.id) return;
    // The top of a zone is the end of its list; cards leave it one at a time.
    const left = deal.zones[from.id].slice();
    const taken = left.splice(Math.max(0, left.length - step.move)).reverse();
    deal.zones[from.id] = left;
    deal.zones[to.id] = [...deal.zones[to.id], ...taken.map((c) => arriving(c, to))];
  } else {
    skip("such action");
  }
}

/**
 * Carries the scenario out on `table`: its setup, then its start. Each does the shared
 * steps once (only `withShared`) and then the player steps for each of `seats`, so a
 * player who joins later is given exactly what the others were.
 */
export function deal(
  source: Source, table: Deal, seats: number[], withShared: boolean, random: () => number
): Deal {
  const next: Deal = { zones: { ...table.zones }, serial: table.serial };
  [source.scenario?.setup, source.scenario?.start].forEach((phase) => {
    if (withShared) phase?.shared?.forEach((step) => runStep(source, next, step, random));
    seats.forEach((player) => phase?.player?.forEach((step) => runStep(source, next, step, random, player)));
  });
  return next;
}

/** The board as it stands, to be saved: which definition sits where, and how. */
export function toBoard(zones: Zones, players: number): Board {
  return {
    schema: "cardgame.board/v1",
    players,
    zones: Object.fromEntries(Object.entries(zones).map(
      ([id, entries]) => [id, entries.map(({ instanceId, ...state }) => state)]
    )),
  };
}

/**
 * Instances a saved board. A card in a zone that no longer exists goes to the shared
 * area; one whose definition is gone is left out. Throws if it isn't a board.
 */
export function fromBoard(source: Source, board: Board, players: number, serial: number): Deal {
  const known = new Set(source.cards.map((c) => c.key));
  const next: Deal = { zones: emptyZones(source.setup, players), serial };
  Object.entries(board.zones).forEach(([id, entries]) => {
    const zone = next.zones[id] ? id : SHARED_AREA;
    entries.forEach((entry) => {
      if (!known.has(entry.card)) return;
      next.zones[zone].push({
        ...entry,
        ...(zone === SHARED_AREA && { x: entry.x ?? 0, y: entry.y ?? 0 }),
        instanceId: `c${++next.serial}`,
      });
    });
  });
  return next;
}

/**
 * Fit the board to a new set of zones. Cards in a zone that no longer exists —
 * a player who has left the table — move to the shared area rather than vanishing,
 * and `positions` decides where: normally exactly where they sat.
 */
export function reconcileZones(
  zones: Zones,
  liveIds: string[],
  positions: Record<string, { x: number; y: number }> = {}
): Zones {
  const next: Zones = {};
  liveIds.forEach((id) => { next[id] = zones[id] ?? []; });

  const moved = Object.entries(zones)
    .filter(([id]) => !next[id])
    .flatMap(([, entries]) => entries)
    .map((c) => ({ ...c, ...(positions[c.instanceId] ?? { x: c.x ?? 0, y: c.y ?? 0 }) }));
  if (moved.length) next[SHARED_AREA] = [...(next[SHARED_AREA] ?? []), ...moved];

  return next;
}
