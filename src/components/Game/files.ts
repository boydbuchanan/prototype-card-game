import Papa from "papaparse";
import { CardData } from "types";
import { makeZip } from "./zip";

/** A path inside `public/`, resolved against whatever base the app is served from. */
export const asset = (path: string) => `${import.meta.env.BASE_URL}${path}`;

/** A game as the files it was made from, kept as text so it can be handed on unchanged. */
export interface GameFiles {
  cards: TextFile[];
  setup: string | null;
  templates: string | null;
  scenario: string | null;
}
export interface TextFile { name: string; text: string }

export const NO_FILES: GameFiles = { cards: [], setup: null, templates: null, scenario: null };

export function filesBytes({ cards, setup, templates, scenario }: GameFiles): number {
  const texts = [...cards.map((f) => f.text), setup, templates, scenario];
  const encoder = new TextEncoder();
  return texts.reduce((n, text) => n + (text ? encoder.encode(text).length : 0), 0);
}

/** Boolean-looking cells become real booleans; everything else stays a string. */
function parseCsv(text: string): Record<string, unknown>[] {
  return Papa.parse<Record<string, unknown>>(text, {
    header: true,
    skipEmptyLines: true,
    transform: (value) => {
      if (value === "true") return true;
      if (value === "false") return false;
      return value;
    },
  }).data;
}

/** A deck is named by its file: "loot.csv" is the deck "loot". */
export const deckName = (file: TextFile) => file.name.replace(/\.csv$/i, "");

/**
 * The card definitions of every deck. Each row is one card of its deck, so a row
 * repeated is a card the deck holds twice.
 */
export function readDecks(files: TextFile[]): CardData[] {
  return files.flatMap((file) => {
    const deck = deckName(file);
    const copies = new Map<string, number>();
    return parseCsv(file.text).map((row) => {
      const n = (copies.get(String(row.id)) ?? 0) + 1;
      copies.set(String(row.id), n);
      return { ...row, deck, key: `${deck}/${row.id}#${n}` } as CardData;
    });
  });
}

async function fetchText(path: string): Promise<string> {
  const res = await fetch(asset(path));
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  return res.text();
}

/**
 * Optional shipped JSON: a data set may not include every file, and a dev server
 * answers a missing one with its HTML page, so anything that isn't JSON is absent.
 */
export async function fetchOptionalJson(path: string): Promise<string | null> {
  try {
    const text = await fetchText(path);
    JSON.parse(text);
    return text;
  } catch {
    return null;
  }
}

/** A data set's files. Its gameSetup.json names the decks, each a CSV beside it. */
export async function fetchGame(dir: string): Promise<GameFiles> {
  const [setup, templates, scenario] = await Promise.all([
    fetchOptionalJson(`${dir}/gameSetup.json`),
    fetchOptionalJson(`${dir}/cardTemplates.json`),
    fetchOptionalJson(`${dir}/scenario.json`),
  ]);
  const decks: string[] = (setup && JSON.parse(setup).Decks) || [];
  const cards = await Promise.all(decks.map(async (deck) => (
    { name: `${deck}.csv`, text: await fetchText(`${dir}/${deck}.csv`) }
  )));
  return { cards, setup, templates, scenario };
}

/** Every card CSV, each as its own file, in one zip. */
export function downloadCardsZip(files: TextFile[], filename = "cards.zip") {
  const entries = files.map((f) => ({ name: f.name, content: f.text }));
  download(new Blob([makeZip(entries)], { type: "application/zip" }), filename);
}

/**
 * Reads the picked files as text, then clears the input so choosing the same
 * file twice in a row still fires a change event.
 */
export async function readPicked(input: HTMLInputElement | null): Promise<TextFile[]> {
  const picked = Array.from(input?.files ?? []);
  const files = await Promise.all(
    picked.map(async (file) => ({ name: file.name, text: await readText(file) }))
  );
  if (input) input.value = "";
  return files;
}

function readText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(file);
  });
}

/** A temporary anchor is the only way for a page to name the file it hands over. */
function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function downloadJsonText(text: string, filename: string) {
  download(new Blob([text], { type: "application/json" }), filename);
}
