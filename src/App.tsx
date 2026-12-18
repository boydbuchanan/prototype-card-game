import React, { useCallback, useRef, useState, useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Link } from "react-router-dom";
import 'App.css';
import "styles/theme.css";
import PlayingCardsLogo from 'CardsLogo';
import Home, { defaultSetup } from 'pages/Home';
import InfoPage from 'pages/Info';

import { BoardState, CardData, CardTemplates, GameSetup, Scenario } from 'types';
import { toScenario } from 'components/Game/scenario';
import { TemplateProvider } from 'components/Game/TemplateContext';
import { Menu, MenuItem } from 'components/Menu';
import {
  asset, downloadCardsZip, downloadJson, downloadUrl, fetchOptionalJson, loadCards, readCards, readJson,
} from 'components/Game/files';

/** A menu item that opens a file picker; its hidden input stays mounted with the menu. */
const UploadItem: React.FC<{
  label: string;
  accept: string;
  onPick: (input: HTMLInputElement | null) => void;
  close: () => void;
}> = ({ label, accept, onPick, close }) => {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <MenuItem onClick={() => { ref.current?.click(); close(); }}>{label}</MenuItem>
      <input type="file" accept={accept} ref={ref} hidden onChange={() => onPick(ref.current)} />
    </>
  );
};

/** A table you can load: `set` is the `?data=` name, empty for the default sandbox. */
interface TableSet { name: string; set: string }
const DEFAULT_TABLES: TableSet[] = [{ name: 'Sandbox', set: '' }];

function App() {
  const [game, setGame] = useState<GameSetup>(defaultSetup);
  const [cards, setCards] = useState<CardData[]>([]);
  const [templates, setTemplates] = useState<CardTemplates | null>(null);
  const [scenario, setScenario] = useState<Scenario | null>(null);
  const [tables, setTables] = useState<TableSet[]>(DEFAULT_TABLES);
  const currentSet = new URLSearchParams(window.location.search).get('data') ?? '';
  const dataDir = currentSet ? `data/${encodeURIComponent(currentSet)}` : 'data';
  // Live board, mirrored up from Home so it can be saved.
  const boardRef = useRef<{ state: BoardState; order: Record<string, string[]>; players: number }>(
    { state: {}, order: {}, players: 1 }
  );

  // Everything the project ships, loaded once. Templates and the scenario are
  // optional: without them cards render blank, or fall back to the first zone.
  // `?data=ruins` loads public/data/ruins/ instead of the sample data; a named
  // set also ships its own gameSetup.json, and may split its cards into decks.
  useEffect(() => {
    const set = new URLSearchParams(window.location.search).get('data');
    const dir = set ? `data/${encodeURIComponent(set)}` : 'data';

    loadCards(dir)
      .then(setCards)
      .catch((err) => console.error('Failed to load cards:', err));

    fetchOptionalJson<CardTemplates>(`${dir}/cardTemplates.json`).then((j) => j && setTemplates(j));
    fetchOptionalJson<Scenario>(`${dir}/scenario.json`).then((j) => j && setScenario(j));
    if (set) fetchOptionalJson<GameSetup>(`${dir}/gameSetup.json`).then((j) => j && setGame(j));
    fetchOptionalJson<TableSet[]>('data/sets.json').then((j) => Array.isArray(j) && j.length && setTables(j));
  }, []);

  // Loading a table replaces everything on the board, so confirm first. The page
  // reloads onto the chosen set, which is also what discards the current state.
  const handleLoad = (table: TableSet) => {
    const ok = window.confirm(
      `Load "${table.name}"?\n\nThe current data will be lost. `
    );
    if (!ok) return;
    const url = new URL(window.location.href);
    if (table.set) url.searchParams.set('data', table.set);
    else url.searchParams.delete('data');
    window.location.assign(url.toString());
  };

  const handleBoardChange = useCallback((board: typeof boardRef.current) => {
    boardRef.current = board;
  }, []);

  // Write the current board out as a scenario — a save file, or a new starting setup.
  const handleSaveBoard = () => {
    const { state, order, players } = boardRef.current;
    downloadJson(toScenario(state, order, players, scenario?.name || 'Saved board'), 'scenario.json');
  };

  return (
    <div className="app-root">
      <Router basename={import.meta.env.BASE_URL}>
        <header className="app-header">
          <PlayingCardsLogo size={28} />
          <span className="app-title">Prototyping Card Game</span>
          <span className="app-byline">by <strong>Boyd Buchanan</strong></span>
          <nav className="app-nav">
            <Link to="/" className="nav-link">Home</Link>
            <Link to="/info" className="nav-link">Info</Link>
          </nav>
          <div className="app-actions">
            <Menu label="Config">
              {(close) => (
                <>
                  <UploadItem close={close} label="Cards CSV" accept=".csv"
                    onPick={(input) => readCards(input, setCards)} />
                  <UploadItem close={close} label="GameSetup JSON" accept=".json,application/json"
                    onPick={(input) => readJson<GameSetup>(input, 'GameSetup', setGame)} />
                  <UploadItem close={close} label="Card Templates" accept=".json,application/json"
                    onPick={(input) => readJson<CardTemplates>(input, 'CardTemplates', setTemplates)} />
                  <UploadItem close={close} label="Scenario" accept=".json,application/json"
                    onPick={(input) => readJson<Scenario>(input, 'Scenario', setScenario)} />
                </>
              )}
            </Menu>
            <Menu label="Save">
              {(close) => (
                <>
                  <MenuItem onClick={() => { handleSaveBoard(); close(); }}>Board (scenario)</MenuItem>
                  <MenuItem onClick={() => {
                    downloadCardsZip(dataDir).catch((err) => console.error('Failed to zip cards:', err));
                    close();
                  }}>
                    Cards (zip)
                  </MenuItem>
                  {/* Filename is case-sensitive on GitHub Pages */}
                  <MenuItem onClick={() => { downloadUrl(asset(`${dataDir}/gameSetup.json`), 'gameSetup.json'); close(); }}>
                    GameSetup JSON
                  </MenuItem>
                </>
              )}
            </Menu>
            <Menu label="Load">
              {(close) => tables.map((t) => (
                <MenuItem key={t.set || 'default'} checked={t.set === currentSet}
                  onClick={() => { close(); handleLoad(t); }}>
                  {t.name}
                </MenuItem>
              ))}
            </Menu>
          </div>
        </header>

        <TemplateProvider templates={templates}>
          <main className="app-main">
            <Routes>
              <Route path="/" element={<Home cardData={cards} gameSetup={game} scenario={scenario} onBoardChange={handleBoardChange} />} />
              <Route path="/info" element={<InfoPage />} />
            </Routes>
          </main>
        </TemplateProvider>
      </Router>
    </div>
  );
}

export default App;
