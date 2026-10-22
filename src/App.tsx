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
import {
  asset, downloadJson, downloadUrl, fetchOptionalJson, loadCards, readCards, readJson,
} from 'components/Game/files';

/** A hidden file input paired with the button that opens it. */
const UploadButton: React.FC<{
  label: string;
  accept: string;
  onPick: (input: HTMLInputElement | null) => void;
}> = ({ label, accept, onPick }) => {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <button className="nav-button" onClick={() => ref.current?.click()}>{label}</button>
      <input type="file" accept={accept} ref={ref} hidden onChange={() => onPick(ref.current)} />
    </>
  );
};

function App() {
  const [game, setGame] = useState<GameSetup>(defaultSetup);
  const [cards, setCards] = useState<CardData[]>([]);
  const [templates, setTemplates] = useState<CardTemplates | null>(null);
  const [scenario, setScenario] = useState<Scenario | null>(null);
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
  }, []);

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
          <PlayingCardsLogo size={48} />
          <div>
            <span className="app-title">Prototyping Card Game</span>
            <span className="app-byline">by <strong>Boyd Buchanan</strong></span>
          </div>
          <nav className="app-nav">
            <Link to="/" className="nav-link">Home</Link>
            <Link to="/info" className="nav-link">Info</Link>
          </nav>
          <div className="app-actions">
            <UploadButton
              label="Upload Cards CSV"
              accept=".csv"
              onPick={(input) => readCards(input, setCards)}
            />
            <UploadButton
              label="Upload GameSetup JSON"
              accept=".json,application/json"
              onPick={(input) => readJson<GameSetup>(input, 'GameSetup', setGame)}
            />
            <UploadButton
              label="Upload Card Templates"
              accept=".json,application/json"
              onPick={(input) => readJson<CardTemplates>(input, 'CardTemplates', setTemplates)}
            />
            <UploadButton
              label="Upload Scenario"
              accept=".json,application/json"
              onPick={(input) => readJson<Scenario>(input, 'Scenario', setScenario)}
            />
            <button className="nav-button" onClick={handleSaveBoard}>Save Board</button>
            <button className="nav-button" onClick={() => downloadUrl(asset('data/cards.csv'), 'cards.csv')}>
              Download Cards CSV
            </button>
            {/* Filename is case-sensitive on GitHub Pages */}
            <button className="nav-button" onClick={() => downloadUrl(asset('data/gameSetup.json'), 'gameSetup.json')}>
              Download GameSetup JSON
            </button>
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
