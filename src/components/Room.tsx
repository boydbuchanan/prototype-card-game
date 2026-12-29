import React, { useState } from "react";
import { PlayAreaHandle } from "components/Board/PlayArea";
import { clampPlayers, zoneIds } from "components/Game/scenario";
import { Menu, MenuItem } from "components/Menu";
import { useInCharge, useRoom, useSession } from "net/SessionContext";
import { Point } from "store/game";
import { useSelector, useStore } from "store/StoreContext";
import "./Room.css";

/** Where an invite sends someone: this site, with the room's code. */
const inviteLink = (code: string) =>
  new URL(`${import.meta.env.BASE_URL}?room=${code}`, window.location.href).toString();

/**
 * Start, join and leave a room; say how many play and who you are; and start the game over.
 * The table is asked where a leaving player's cards sit, so it can leave them there.
 */
export const RoomMenu: React.FC<{ playArea: React.RefObject<PlayAreaHandle | null> }> = ({ playArea }) => {
  const session = useSession();
  const room = useRoom();
  const store = useStore();
  const inCharge = useInCharge();
  const setup = useSelector((s) => s.game.setup);
  const players = useSelector((s) => s.game.players);
  const [code, setCode] = useState("");
  const me = room.peers.find((p) => p.id === room.selfId);

  const reset = () => {
    const whose = room.status === "in" ? ", for everyone in the room" : "";
    if (window.confirm(`Reset the game?\n\nThe scenario is set up again from the start${whose}.`)) {
      store.dispatch({ type: "game/reset" });
    }
  };
  const resetItem = (close: () => void) => inCharge && (
    <MenuItem onClick={() => { close(); reset(); }}>Reset game</MenuItem>
  );

  /**
   * Add or remove a player. Cards of a player who goes move to the shared area
   * at exactly the spot they were sitting — measured here, while the old layout is
   * still on screen.
   */
  const changePlayers = (delta: number) => {
    const current = store.getState().game;
    const next = clampPlayers(current.setup, current.players + delta);
    const live = new Set(zoneIds(current.setup, next));
    const positions: Record<string, Point> = {};
    Object.entries(current.zones).forEach(([zoneId, entries]) => {
      if (live.has(zoneId)) return;
      entries.forEach(({ instanceId }) => {
        // A buried stack card has no element of its own; fall back to its zone.
        const el =
          document.querySelector<HTMLElement>(`[data-instance-id="${CSS.escape(instanceId)}"]`) ??
          document.querySelector<HTMLElement>(`[data-zone="${CSS.escape(zoneId)}"]`);
        if (!el || !playArea.current) return;
        const r = el.getBoundingClientRect();
        positions[instanceId] = playArea.current.toCanvas(r.left + r.width / 2, r.top + r.height / 2);
      });
    });
    store.dispatch({ type: "players/set", players: next, positions });
  };

  const playerCount = inCharge && (
    <div className="room-field">
      Players
      <span className="room-count">
        <button
          className="nav-button"
          aria-label="Remove a player"
          disabled={players <= clampPlayers(setup, 0)}
          onClick={() => changePlayers(-1)}
        >
          −
        </button>
        <span>{players}</span>
        <button
          className="nav-button"
          aria-label="Add a player"
          disabled={players >= clampPlayers(setup, players + 1)}
          onClick={() => changePlayers(1)}
        >
          +
        </button>
      </span>
    </div>
  );

  return (
    <Menu label="Room">
      {(close) => room.status === "solo" ? (
        <>
          {playerCount}
          {resetItem(close)}
          <MenuItem onClick={() => { session.create(); close(); }}>Create room</MenuItem>
          <form
            className="room-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (!code.trim()) return;
              session.join(code);
              setCode("");
              close();
            }}
          >
            <input
              value={code}
              placeholder="Room code"
              aria-label="Room code"
              maxLength={8}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
            />
            <button className="nav-button" type="submit" disabled={!code.trim()}>Join</button>
          </form>
        </>
      ) : (
        <>
          <div className="room-code">Room <b>{room.code}</b></div>
          <MenuItem onClick={() => { navigator.clipboard?.writeText(inviteLink(room.code!)); close(); }}>
            Copy invite link
          </MenuItem>
          {me && (
            <>
              <label className="room-field">
                Your number
                <input
                  type="number"
                  min={1}
                  max={999}
                  value={me.number}
                  onChange={(e) => session.setProfile({ number: Number(e.target.value) })}
                />
              </label>
              <label className="room-field">
                Colour
                <input
                  type="color"
                  value={me.colour}
                  onChange={(e) => session.setProfile({ colour: e.target.value })}
                />
              </label>
            </>
          )}
          {playerCount}
          {resetItem(close)}
          <MenuItem onClick={() => { session.leave(); close(); }}>Leave room</MenuItem>
        </>
      )}
    </Menu>
  );
};

/** Says what has happened to the room, until it is dismissed. */
export const RoomNotice: React.FC = () => {
  const session = useSession();
  const { notice } = useRoom();
  if (!notice) return null;
  return (
    <div className="room-notice" role="status">
      <span>{notice}</span>
      <button className="nav-button" onClick={session.dismissNotice}>Dismiss</button>
    </div>
  );
};
