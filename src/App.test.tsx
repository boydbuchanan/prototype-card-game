import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import fs from 'node:fs';
import App from './App';

/** Serves `public/` to the app's fetches. */
const fetchPublic = vi.fn(async (url: string) => {
  const path = `public${url}`;
  return fs.existsSync(path)
    ? new Response(fs.readFileSync(path, 'utf8'))
    : new Response('', { status: 404 });
});

beforeEach(() => {
  vi.stubGlobal('fetch', fetchPublic);
  vi.stubGlobal('confirm', () => true);
});
afterEach(() => {
  cleanup();
  window.localStorage.clear();
  fetchPublic.mockClear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  window.history.pushState({}, '', '/');
});

const cards = (root: HTMLElement) => Array.from(root.querySelectorAll<HTMLElement>('[data-instance-id]'));
const item = (name: string) => screen.getByRole('menuitem', { name, hidden: true });
const inputs = (root: HTMLElement) => root.querySelectorAll<HTMLInputElement>('input[type=file]');

/** The app as it opens, once the sandbox it starts with has arrived. */
async function loadSandbox() {
  const view = render(<App />);
  await waitFor(() => expect(cards(view.container).length).toBeGreaterThan(0));
  return view;
}

test('starts with a shuffled deck and a hand for each player, and nothing in the middle', async () => {
  const { container } = await loadSandbox();
  expect(screen.getByText(/Prototyping Card Game/i)).toBeInTheDocument();
  const zones = Array.from(container.querySelectorAll<HTMLElement>('[data-zone]'), (z) => z.dataset.zone);
  expect(zones).toEqual(['Deck-1', 'Hand-1', 'Discard-1', 'Deck-2', 'Hand-2', 'Discard-2']);
  for (const player of [1, 2]) {
    expect(container.querySelectorAll(`[data-zone="Hand-${player}"] [data-instance-id]`)).toHaveLength(3);
    expect(container.querySelector(`[data-zone="Deck-${player}"] [data-instance-id] .card-back`)).toBeTruthy();
  }
  expect(container.querySelector('.area-card')).toBeNull();
});

test('a ?data= link loads that set', async () => {
  window.history.pushState({}, '', '/?data=holdem');
  const { container } = render(<App />);
  await waitFor(() => expect(cards(container).length).toBeGreaterThan(0));
});

test('the board survives a visit to another page', async () => {
  const { container } = await loadSandbox();
  const id = cards(container)[0].dataset.instanceId!;
  const card = () => container.querySelector<HTMLElement>(`[data-instance-id="${id}"]`)!;
  fireEvent.click(item('Click to turn cards'));
  fireEvent.contextMenu(card());
  fireEvent.click(screen.getByText('Info'));
  fireEvent.click(screen.getByText('Home'));
  expect(card().dataset.rotation).toBe('90');
});

test('a right click turns a card only once that is switched on, and it is remembered', async () => {
  const first = await loadSandbox();
  const card = () => cards(first.container)[0];
  fireEvent.contextMenu(card());
  expect(card().dataset.rotation).toBe('0');

  fireEvent.click(item('Click to turn cards'));
  fireEvent.contextMenu(card());
  expect(card().dataset.rotation).toBe('90');

  cleanup();
  const again = await loadSandbox();
  fireEvent.contextMenu(cards(again.container)[0]);
  expect(cards(again.container)[0].dataset.rotation).toBe('90');
});

test('Reset game puts the scenario back as it started', async () => {
  const { container } = await loadSandbox();
  const card = () => cards(container)[0];
  const flipped = () => !!card().querySelector('.card-back');
  const faceDown = flipped();
  fireEvent.mouseEnter(card());
  fireEvent.keyDown(window, { key: 'e' });
  fireEvent.keyDown(window, { key: 'f' });
  expect(card().dataset.rotation).toBe('90');

  fireEvent.click(item('Reset game'));
  expect(card().dataset.rotation).toBe('0');
  expect(flipped()).toBe(faceDown);
});

test('keys act on the hovered card', async () => {
  const { container } = await loadSandbox();
  const card = cards(container)[0];
  fireEvent.mouseEnter(card);
  for (const key of ['ArrowRight', 'ArrowUp']) fireEvent.keyDown(window, { key });
  expect(card.dataset.rotation).toBe('270');
  for (const key of ['q', 'e', 's']) fireEvent.keyDown(window, { key });
  expect(card.dataset.rotation).toBe('0');
  const back = card.querySelector('.card')!.className;
  fireEvent.keyDown(window, { key: 'f' });
  expect(card.querySelector('.card')!.className).not.toBe(back);
});

test('seats and players are set apart, players within what the game allows', async () => {
  const { container } = await loadSandbox();
  // The player count sits in the Room menu, which is closed but still there.
  const button = (name: string) => screen.getByRole('button', { name, hidden: true });
  const press = (name: string) => fireEvent.click(button(name));
  const seats = () => container.querySelectorAll('.seat').length;
  const decks = () => container.querySelectorAll('[data-zone^="Deck-"]').length;
  fireEvent.click(screen.getByRole('button', { name: /Table/ }));
  expect([seats(), decks()]).toEqual([2, 2]);

  press('Add a seat');
  press('Add a seat');
  expect([seats(), decks()]).toEqual([4, 2]);

  press('Add a player');
  expect([seats(), decks()]).toEqual([4, 3]);
  expect(container.querySelectorAll('[data-zone="Hand-3"] [data-instance-id]')).toHaveLength(3);
  press('Add a player');
  expect(button('Add a player')).toBeDisabled();
  expect(button('Add a player').closest('[role="menu"]')).toBeTruthy();
  expect(container.querySelector('.control-panel')).not.toHaveTextContent('Players');

  press('Remove a player');
  expect([seats(), decks()]).toEqual([4, 3]);
});

test('Save hands back the uploaded files, not the shipped ones', async () => {
  const { container } = await loadSandbox();
  const csv = 'id,cardName,cardType\nZZ,Mine,Other\n';
  fireEvent.change(inputs(container)[0], { target: { files: [new File([csv], 'standard.csv')] } });
  // A one-card deck each, dealt straight to hand.
  await waitFor(() => expect(cards(container)).toHaveLength(2));
  expect(container.textContent).toContain('Mine');
  const setup = '{"SharedZones":[],"PlayerZones":[]}';
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  fireEvent.change(inputs(container)[1], { target: { files: [new File([setup], 's.json')] } });
  await waitFor(() => expect(cards(container)).toHaveLength(0));

  const blobs: Blob[] = [];
  URL.createObjectURL = (blob) => { blobs.push(blob as Blob); return 'blob:x'; };
  URL.revokeObjectURL = () => {};
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  const text = (blob: Blob) => new Promise<string>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.readAsText(blob);
  });

  const saveItems = screen.getAllByRole('menuitem', { name: 'GameSetup JSON', hidden: true });
  fireEvent.click(saveItems[saveItems.length - 1]);
  fireEvent.click(item('Cards (zip)'));
  expect(await text(blobs[0])).toBe(setup);
  expect(await text(blobs[1])).toContain('ZZ,Mine,Other');
});

test('a setup without zones blanks the rows but keeps the app usable', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  const { container } = await loadSandbox();
  fireEvent.change(inputs(container)[1], {
    target: { files: [new File(['{"SharedZones":[{"RowName":"x"}]}'], 's.json')] },
  });
  await waitFor(() => expect(container.querySelector('.zone-container')).toBeNull());
  expect(item('Sandbox')).toBeInTheDocument();
});
