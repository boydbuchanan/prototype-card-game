import React, { useRef, useState, useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Link } from "react-router-dom";
import 'App.css';
import "styles/theme.css";
import PlayingCardsLogo from 'CardsLogo';
import Home from 'pages/Home';
import { PlayAreaHandle } from 'components/Board/PlayArea';
import InfoPage from 'pages/Info';

import { toBoard } from 'components/Game/scenario';
import { TemplateProvider } from 'components/Game/TemplateContext';
import { Menu, MenuItem } from 'components/Menu';
import {
  downloadCardsZip, downloadJsonText, fetchGame, fetchOptionalJson, GameFiles, readPicked, TextFile,
} from 'components/Game/files';
import { createGameStore, GameStore } from 'store/game';
import { StoreProvider, useSelector, useStore } from 'store/StoreContext';
import { createSession } from 'net/session';
import { SessionProvider, useInCharge, useRoom } from 'net/SessionContext';
import { RoomMenu, RoomNotice } from 'components/Room';

/** The rooms live beside the site, on the server that serves it. */
const serverUrl = () => {
  const url = new URL(`${import.meta.env.BASE_URL}ws`, window.location.href);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  return url.toString();
};

/** A menu item that opens a file picker; its hidden input stays mounted with the menu. */
const UploadItem: React.FC<{
  label: string;
  accept: string;
  multiple?: boolean;
  onPick: (files: TextFile[]) => void;
  close: () => void;
}> = ({ label, accept, multiple, onPick, close }) => {
  const ref = useRef<HTMLInputElement>(null);
  const handleChange = () => {
    readPicked(ref.current)
      .then((files) => files.length && onPick(files))
      .catch((err) => console.error(`Failed to read ${label}:`, err));
  };
  return (
    <>
      <MenuItem onClick={() => { ref.current?.click(); close(); }}>{label}</MenuItem>
      <input type="file" accept={accept} multiple={multiple} ref={ref} hidden onChange={handleChange} />
    </>
  );
};

/** A table you can load: `set` is the `?data=` name, empty for the sandbox. */
interface TableSet { name: string; set: string }
const DEFAULT_TABLES: TableSet[] = [{ name: 'Sandbox', set: '' }];

const dataDir = (set: string) => (set ? `data/${encodeURIComponent(set)}` : 'data');

function loadSet(store: GameStore, set: string, isStale: () => boolean = () => false) {
  fetchGame(dataDir(set))
    .then((files) => { if (!isStale()) store.dispatch({ type: 'game/load', files }); })
    .catch((err) => console.error('Failed to load table:', err));
}

const HeaderActions: React.FC<{ playArea: React.RefObject<PlayAreaHandle | null> }> = ({ playArea }) => {
  const store = useStore();
  const files = useSelector((s) => s.game.files);
  const room = useRoom();
  const clickToTurn = useSelector((s) => s.local.clickToTurn);
  // Bringing in files is the host's alone; everyone can save what they have.
  const mayLoad = useInCharge();
  const [tables, setTables] = useState<TableSet[]>(DEFAULT_TABLES);

  useEffect(() => {
    fetchOptionalJson('data/sets.json').then((text) => {
      const list: unknown = text && JSON.parse(text);
      if (Array.isArray(list) && list.length) setTables(list);
    });
  }, []);

  // Invalid JSON throws out of the dispatch and leaves the game as it was.
  const upload = (changed: Partial<GameFiles>) => {
    try {
      store.dispatch({ type: 'game/upload', files: changed });
    } catch (err) {
      console.error('Invalid file:', err);
    }
  };

  // Loading a table replaces everything on the board, so confirm first.
  const handleLoad = (table: TableSet) => {
    const whose = room.status === 'in' ? 'for everyone in the room ' : '';
    if (!window.confirm(`Load "${table.name}"?\n\nThe current data ${whose}will be lost. `)) return;
    loadSet(store, table.set);
  };

  const handleSaveBoard = () => {
    const { zones, players } = store.getState().game;
    downloadJsonText(JSON.stringify(toBoard(zones, players), null, 2), 'board.json');
  };

  // A file that isn't a board throws out of the dispatch and leaves the table as it was.
  const loadBoard = (text: string) => {
    try {
      store.dispatch({ type: 'board/load', text });
    } catch (err) {
      console.error('Invalid board:', err);
    }
  };

  return (
    <div className="app-actions">
      <RoomMenu playArea={playArea} />
      {mayLoad && <Menu label="Config">
        {(close) => (
          <>
            <UploadItem close={close} label="Cards CSV" accept=".csv" multiple
              onPick={(picked) => upload({ cards: picked })} />
            <UploadItem close={close} label="GameSetup JSON" accept=".json,application/json"
              onPick={([file]) => upload({ setup: file.text })} />
            <UploadItem close={close} label="Card Templates" accept=".json,application/json"
              onPick={([file]) => upload({ templates: file.text })} />
            <UploadItem close={close} label="Scenario" accept=".json,application/json"
              onPick={([file]) => upload({ scenario: file.text })} />
            <UploadItem close={close} label="Saved board" accept=".json,application/json"
              onPick={([file]) => loadBoard(file.text)} />
          </>
        )}
      </Menu>}
      <Menu label="Save">
        {(close) => (
          <>
            <MenuItem onClick={() => { handleSaveBoard(); close(); }}>Board</MenuItem>
            {files.scenario && (
              <MenuItem onClick={() => { downloadJsonText(files.scenario!, 'scenario.json'); close(); }}>
                Scenario
              </MenuItem>
            )}
            {files.cards.length > 0 && (
              <MenuItem onClick={() => { downloadCardsZip(files.cards); close(); }}>Cards (zip)</MenuItem>
            )}
            {files.setup && (
              <MenuItem onClick={() => { downloadJsonText(files.setup!, 'gameSetup.json'); close(); }}>
                GameSetup JSON
              </MenuItem>
            )}
            {files.templates && (
              <MenuItem onClick={() => { downloadJsonText(files.templates!, 'cardTemplates.json'); close(); }}>
                Card Templates
              </MenuItem>
            )}
          </>
        )}
      </Menu>
      {mayLoad && <Menu label="Load">
        {(close) => tables.map((t) => (
          <MenuItem key={t.set || 'default'} onClick={() => { close(); handleLoad(t); }}>
            {t.name}
          </MenuItem>
        ))}
      </Menu>}
      <Menu label="Settings">
        {(close) => (
          <MenuItem
            checked={clickToTurn}
            onClick={() => { store.dispatch({ type: 'local/clickToTurn', on: !clickToTurn }); close(); }}
          >
            Click to turn cards
          </MenuItem>
        )}
      </Menu>
    </div>
  );
};

const Shell: React.FC = () => {
  const templates = useSelector((s) => s.game.templates);
  /** The table, when its page is showing. */
  const playArea = useRef<PlayAreaHandle>(null);
  return (
    <div className="app-root">
      <Router basename={import.meta.env.BASE_URL}>
        <header className="app-header">
          <PlayingCardsLogo size={28} />
          <span className="app-title">Prototyping Card Game</span>
          <nav className="app-nav">
            <Link to="/" className="nav-link">Home</Link>
            <Link to="/info" className="nav-link">Info</Link>
          </nav>
          <HeaderActions playArea={playArea} />
        </header>
        <RoomNotice />

        <TemplateProvider templates={templates}>
          <main className="app-main">
            <Routes>
              <Route path="/" element={<Home playArea={playArea} />} />
              <Route path="/info" element={<InfoPage />} />
            </Routes>
          </main>
        </TemplateProvider>
      </Router>
    </div>
  );
};

function App() {
  // Above the router, so changing page never touches the game.
  const [store] = useState(createGameStore);
  const [session] = useState(() => createSession(store, serverUrl()));

  // A `?room=<code>` invite joins that room. Once only: joining twice would be two players.
  const invited = useRef(false);
  useEffect(() => {
    const code = new URLSearchParams(window.location.search).get('room');
    if (!code || invited.current) return;
    invited.current = true;
    session.join(code);
  }, [session]);

  // The table arrives with the sandbox on it, or the set a `?data=<name>` link names.
  // An invite brings its room's game instead.
  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    if (query.has('room')) return;
    let stale = false;
    loadSet(store, query.get('data') ?? '', () => stale);
    return () => { stale = true; };
  }, [store]);

  return (
    <StoreProvider store={store}>
      <SessionProvider session={session}>
        <Shell />
      </SessionProvider>
    </StoreProvider>
  );
}

export default App;
