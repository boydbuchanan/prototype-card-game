
import { CardFace, CardZoneType, Position, TableShape } from "enums";

// A card definition: identity plus arbitrary columns from a deck's CSV; card templates
// read those by name via a region's `column`. Presentation lives in the template, not here.
// Nothing is on the table until a scenario makes an instance of one (a BoardCard).
export interface CardData {
  /** "<deck>/<id>#<n>": the row of a deck, n telling apart rows that share an id. */
  key: string;
  /** The deck it belongs to: its CSV's name. */
  deck: string;
  /** The creator's id. */
  id: string;
  cardName: string;
  cardType: string;
  [column: string]: unknown;
}

export interface GameSetup {
  /** Fewest and most who can play. How many are playing belongs to the room. */
  MinPlayers?: number;
  MaxPlayers?: number;
  /** The decks this game uses, each read from `<name>.csv`. */
  Decks?: string[];
  /** Centre of the table. */
  SharedZones: RowSetup[],
  /** Authored once, given to every player. */
  PlayerZones: RowSetup[],
  /** Fixed to the screen: never pans, zooms or rotates. */
  FloatingZones?: RowSetup[],
}
export interface RowSetup {
  RowName: string,
  Zones: ZoneSetup[],
  OnTable?: boolean,
}
export interface ZoneSetup {
  Name: string;
  CardDisplay: CardFace;
  ZoneType: CardZoneType;
  TextPosition?: Position;
}

/* ---------- Board state ---------- */

/**
 * One card on the table: an instance of a definition. Which zone it is in, and where it
 * sorts, are not recorded here: both come from the array that holds it.
 */
export interface BoardCard {
  instanceId: string;
  /** The `key` of the definition it was made from. */
  card: string;
  /** Degrees. Any multiple of 90. */
  rotation: number;
  faceUp: boolean;
  /** Position within the shared area, from the table centre. Other zones ignore it. */
  x?: number;
  y?: number;
}

/** Zone id to its cards, in order. Every card is in exactly one of these arrays. */
export type Zones = Record<string, BoardCard[]>;

/** A saved board (cardgame.board/v1): what was on the table, and where. */
export interface Board {
  schema?: string;
  players: number;
  zones: Record<string, Omit<BoardCard, "instanceId">[]>;
}

/* ---------- Scenario (cardgame.scenario/v2) ---------- */

/** One thing done while setting up. Zones are named as in `findZone`. */
export type Step =
  /** Makes a card of everything in a deck, into a zone. */
  | { instance: string; into: string }
  | { shuffle: string }
  /** Takes cards from the top of one zone to another. */
  | { move: number; from: string; to: string };

export interface Phase {
  /** Done once. */
  shared?: Step[];
  /** Done for each player, with that player's zones. */
  player?: Step[];
}

/** How to get from definitions to a table ready to play: `setup`, then `start`. */
export interface Scenario {
  schema?: string;
  name?: string;
  /** How many play unless the room says otherwise. */
  players?: number;
  setup?: Phase;
  start?: Phase;
}

/* ---------- Card templates (cardgame.templates/v1) ---------- */

export type RegionRotation = 0 | 90 | 180 | 270;
export type RegionAlign = "start" | "center" | "end";

/** Everything a region can be styled with. Set in `styles`, inline, or on the region. */
export interface RegionStyle {
  /** A CSS colour or gradient, or the URL of an image (`.svg` included). */
  bg?: string;
  color?: string;
  /** px at the template's base card size; scales with the card. */
  size?: number;
  weight?: number;
  align?: RegionAlign;
  /** Corner radius in px at the template's base card size. */
  radius?: number;
  /**
   * A built-in shape drawn as the region's background: circle, square, triangle, diamond,
   * pentagon, hexagon, octagon, heart, star4, star5, star6, chevron, arrow, gonfalon, pennon.
   */
  shape?: string;
  fill?: string;
  /** Defaults to `color`, so the border, text and icon match. */
  stroke?: string;
  strokeWidth?: number;
  /** Which way the shape points. Default "up". */
  orientation?: "up" | "right" | "down" | "left";
}

export interface Region extends RegionStyle {
  /** [x, y, w, h] as a percentage of the card. */
  rect: [number, number, number, number];
  rotate?: RegionRotation;
  /** Column of the deck's CSV to draw as text. Omit for a background-only region. */
  column?: string;
  /** A name from `styles`, or an object defining one inline. */
  style?: string | RegionStyle;
}

export interface CardTemplate {
  /** The card's background image: a URL, or a CSS colour or gradient. */
  frame?: string;
  regions: Region[];
}

export interface CardTemplates {
  schema?: string;
  card: {
    width: number;
    height: number;
    radius?: number;
    /** The colour of a border round the outside of every card, face or back. None if unset. */
    stroke?: string;
    /** Its width in px. Default 1. */
    strokeWidth?: number;
  };
  styles?: Record<string, RegionStyle>;
  /** Keyed by cardType. */
  templates: Record<string, CardTemplate>;
}
