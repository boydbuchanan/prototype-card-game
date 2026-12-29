"use client";

import React, { useState, useMemo, useEffect, useCallback, useRef } from "react";
import Zone from "components/Board/Zone";
import Card from "components/Board/Card";
import { PlayArea, PlayAreaHandle } from "components/Board/PlayArea";
import { TableShape } from "enums";
import { DragProvider, DropTarget, Grab } from "components/Game/drag";
import Presence, { Carry } from "components/Board/Presence";
import { useInCharge, useRoom, useSession } from "net/SessionContext";
import { buildTable, Seat } from "components/Game/seats";
import { RealUnit, stepTableSize, TableSize, UNIT_LABEL } from "components/Game/units";
import { SHARED_AREA, ZoneRow, zoneRows } from "components/Game/scenario";
import { seatCount, shuffled, TableSettings, tableSize } from "store/game";
import { useSelector, useStore } from "store/StoreContext";

import "styles/Play.css";
import { BoardCard, CardData } from "types";

/** Shared empty list, so a zone with no cards keeps a stable `cards` identity. */
const NO_CARDS: BoardCard[] = [];

const SHAPE_LABEL: Record<TableShape, string> = {
  [TableShape.Square]: "Square",
  [TableShape.Round]: "Round",
  [TableShape.Rectangle]: "Rect",
};

export function Page({ playArea }: { playArea: React.RefObject<PlayAreaHandle | null> }) {
  const store = useStore();
  const { dispatch } = store;
  const game = useSelector((s) => s.game.setup);
  const cards = useSelector((s) => s.game.cards);
  const zones = useSelector((s) => s.game.zones);
  const files = useSelector((s) => s.game.files);
  const held = useSelector((s) => s.held);
  const session = useSession();
  const { status } = useRoom();
  const players = useSelector((s) => s.game.players);
  const settings = useSelector((s) => s.table);
  const chosenSeat = useSelector((s) => s.local.viewSeat);
  const setupOpen = useSelector((s) => s.local.setupOpen);
  const clickToTurn = useSelector((s) => s.local.clickToTurn);
  const inCharge = useInCharge();
  /**
   * A player with no zones of their own needs no seat — there is nothing to lay
   * out in front of them. A solitaire table is the shared zones and nothing else,
   * so the seats, the seat labels and the view-from control all fall away unless
   * seats are asked for.
   */
  const hasPlayerAreas = useMemo(() => zoneRows(game, "player", 1).length > 0, [game]);
  const seated = hasPlayerAreas ? players : 0;
  const seats = seatCount(settings, seated);
  const size = useMemo(() => tableSize(settings, seats), [settings, seats]);
  const table = useMemo(
    () => buildTable(settings.shape, seats, size, settings.unit),
    [settings.shape, settings.unit, size, seats]
  );

  /** The chosen seat, or the last one if the table has since lost seats. */
  const viewSeat = Math.max(0, Math.min(chosenSeat, table.seats.length - 1));

  /**
   * The card the pointer is currently over. Passing interaction state, kept in
   * this page — never part of the game, never saved.
   */
  const [activeCardId, setActiveCardId] = useState<string | null>(null);
  // Mirrors `activeCardId` for the keydown handler below, so it never closes
  // over a stale value between renders.
  const activeCardRef = useRef<string | null>(null);
  useEffect(() => { activeCardRef.current = activeCardId; }, [activeCardId]);

  const hoverCard = useCallback((id: string) => setActiveCardId(id), []);
  // Clears only if this card is still the current one, so a leave event from a
  // card the pointer has already moved past can't clobber the next hover.
  const unhoverCard = useCallback(
    (id: string) => setActiveCardId((cur) => (cur === id ? null : cur)),
    []
  );
  /** The card being dragged by this player. */
  const carry = useRef<Carry | null>(null);
  /** Counts our own changes to the table, each of which re-frames our view. */
  const [tableEdits, setTableEdits] = useState(0);
  // A new game or a new room re-frames too, as does our own change to the players (only
  // whoever is in charge can make one). Other people's tweaks leave our view alone.
  const ownPlayers = inCharge ? players : 0;
  const fitKey = useMemo(() => ({}), [files, status === "in", tableEdits, ownPlayers]);

  // Card definitions by key — the catalogue, never mutated by play.
  const catalogue = useMemo(
    () => new Map<string, CardData>(cards.map((c) => [c.key, c])),
    [cards]
  );

  // Every zone id, label and layout hint comes from here — one source, so the
  // ids the zones are keyed by can never drift from the ids that get rendered.
  const sharedRows = useMemo(() => zoneRows(game, "shared"), [game]);
  const floatingRows = useMemo(() => zoneRows(game, "floating"), [game]);
  /**
   * Each seat's rows, split by whether they occupy table space. On-table rows
   * stack inward from the table edge; off-table rows hang outward in front of
   * the player, taking no room on the surface.
   */
  const seatRows = useMemo(
    () => table.seats.map((s) => {
      // A seat beyond the players is empty: somewhere to look from, with no zones.
      const rows = s.index < players ? zoneRows(game, "player", s.index + 1) : [];
      return {
        onTable: rows.filter((r) => r.onTable),
        offTable: rows.filter((r) => !r.onTable),
      };
    }),
    [game, table, players]
  );
  // The seat is a point on the perimeter; the two stacks anchor to it from either side.
  const seatStyles = useMemo(
    () => table.seats.map((s) => ({
      transform: `translate(${s.x}px, ${s.y}px) rotate(${s.angle}deg)`,
    })),
    [table]
  );

  /**
   * All rotation goes through here. Deltas, deliberately unbounded:
   * wrapping 0 to 270 would spin the card three quarters the wrong way.
   */
  const rotateBy = useCallback(
    (id: string, delta: number) => dispatch({ type: "card/rotate", id, delta }),
    [dispatch]
  );

  /** Ctrl/Cmd + click flips the card; a plain click turns it, if that is switched on. */
  const clickCard = useCallback(
    (id: string, mods: { ctrlKey: boolean; metaKey: boolean }) => {
      if (mods.ctrlKey || mods.metaKey) dispatch({ type: "card/flip", id });
      else if (clickToTurn) rotateBy(id, -90);
    },
    [dispatch, rotateBy, clickToTurn]
  );
  /** The right click's half of the same setting. */
  const turnOnClick = clickToTurn ? rotateBy : undefined;

  /**
   * Keyboard equivalents of the card gestures above, aimed at whichever card the
   * pointer is currently over. WASD and QE mirror the arrow keys and F, for a
   * one-handed left-hand layout. Ignored while a modifier key is held (so Ctrl+F
   * doesn't hijack Find, Alt+Left doesn't hijack back) or while focus sits in a
   * form control (so the table-size inputs keep their native arrow-key behaviour).
   */
  useEffect(() => {
    const isFormField = (el: Element | null) =>
      !!el && ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName);

    const onKeyDown = (e: KeyboardEvent) => {
      const id = carry.current?.id ?? activeCardRef.current;
      if (!id || e.ctrlKey || e.metaKey || e.altKey) return;
      if (isFormField(document.activeElement)) return;

      switch (e.key) {
        case "ArrowLeft": case "q": case "Q": e.preventDefault(); rotateBy(id, -90); break;
        case "ArrowRight": case "e": case "E": e.preventDefault(); rotateBy(id, 90); break;
        case "ArrowUp": case "w": case "W": e.preventDefault(); rotateBy(id, 180); break;
        case "ArrowDown": case "s": case "S": e.preventDefault(); dispatch({ type: "card/resetRotation", id }); break;
        case "f": case "F": e.preventDefault(); dispatch({ type: "card/flip", id }); break;
        case "a": case "A": e.preventDefault(); dispatch({ type: "card/nudge", id, direction: -1 }); break;
        case "d": case "D": e.preventDefault(); dispatch({ type: "card/nudge", id, direction: 1 }); break;
        default: return;
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [dispatch, rotateBy]);

  const holds = useCallback(
    (id: string) => store.getState().held[id] === session.getInfo().selfId,
    [store, session]
  );

  /** Picking a card up takes it out of its zone, into the shared area under the pointer. */
  const handleGrab = useCallback((id: string, grab: Grab) => {
    const area = playArea.current;
    if (!area) return false;
    const at = area.toCanvas(grab.clientX - grab.offX, grab.clientY - grab.offY);
    const pointer = area.toCanvas(grab.clientX, grab.clientY);
    dispatch({ type: "card/grab", id, at });
    if (!holds(id)) return false;
    carry.current = { id, dx: at.x - pointer.x, dy: at.y - pointer.y };
    session.setCursor({ ...pointer, card: carry.current });
    return true;
  }, [dispatch, holds, session]);

  const canvasPoint = useCallback(
    (at: { clientX: number; clientY: number }) =>
      playArea.current?.toCanvas(at.clientX, at.clientY) ?? { x: at.clientX, y: at.clientY },
    []
  );

  /**
   * A card was released. Inside a zone it joins that zone's array; anywhere else
   * it stays in the shared area at those coordinates.
   */
  const handleDrop = useCallback((id: string, target: DropTarget) => {
    // target.clientX/Y is the card's centre, which is rotation-invariant.
    const at = canvasPoint(target);
    if (!target.zone) return dispatch({ type: "card/drop", id, zone: SHARED_AREA, at });
    const others = store.getState().game.zones[target.zone] ?? [];
    const before = target.index === undefined ? undefined : others[target.index]?.instanceId;
    dispatch({ type: "card/drop", id, zone: target.zone, before, at });
  }, [store, dispatch, canvasPoint]);

  /** A drag that just stops leaves the card where it last was. */
  const handleCancel = useCallback((id: string, centre: { clientX: number; clientY: number }) => {
    // The last cursor is in table coordinates, so it holds even if the page is closing.
    const last = session.cursors.get(session.getInfo().selfId);
    const at = last?.card?.id === id
      ? { x: last.x + last.card.dx, y: last.y + last.card.dy }
      : canvasPoint(centre);
    dispatch({ type: "card/drop", id, zone: SHARED_AREA, at });
  }, [dispatch, session, canvasPoint]);

  const handleDragEnd = useCallback(() => { carry.current = null; }, []);

  const changeSeats = (delta: number) => {
    dispatch({ type: "seats/set", seats: table.seats.length + delta });
    setTableEdits((n) => n + 1);
  };

  const changeTable = (change: Partial<TableSettings>) => {
    dispatch({ type: "table/change", change });
    setTableEdits((n) => n + 1);
  };

  const renderRows = (rows: ZoneRow[], cls: string, keyPrefix = "") =>
    rows.map((row) => (
      <div key={keyPrefix + row.rowName} className={cls}>
        {row.zones.map((zone) => (
          <Zone
            key={zone.id}
            zone={zone}
            cards={zones[zone.id] ?? NO_CARDS}
            catalogue={catalogue}
            onRotateBy={turnOnClick}
            activeCardId={activeCardId}
            onHoverCard={hoverCard}
            onUnhoverCard={unhoverCard}
            actions={[{
              label: "Shuffle",
              onSelect: () => dispatch({
                type: "zone/reorder", zone: zone.id, ids: shuffled(zones[zone.id] ?? NO_CARDS),
              }),
              disabled: (zones[zone.id]?.length ?? 0) < 2,
            }]}
          />
        ))}
      </div>
    ));

  const floating = floatingRows.length ? (
    <div className="floating">{renderRows(floatingRows, "floating-row")}</div>
  ) : null;

  const isRound = settings.shape === TableShape.Round;
  /** The next chart sizes either side of the one in use. */
  const sizedFor = settings.sizeFor ?? seats;
  const smaller = stepTableSize(settings.shape, sizedFor, -1);
  const larger = stepTableSize(settings.shape, sizedFor, 1);

  const sizeInput = (axis: "width" | "height", label: string) => (
    <input
      className="control-number"
      type="number"
      min={1}
      step={1}
      aria-label={label}
      value={size[axis]}
      onChange={(e) => {
        const v = Math.round(Number(e.target.value));
        if (!Number.isFinite(v) || v < 1) return;
        // A round table is one measurement: its diameter drives both axes.
        changeTable({ size: isRound ? { width: v, height: v } : { ...size, [axis]: v } });
      }}
    />
  );

  /**
   * Setting up the table is a rare act; changing whose seat you are looking from
   * is not. So the setup collapses and the view stays out.
   */
  const tableSetup = (
    <div className="control-panel">
      <div className="control-group">
        <span className="control-label">Table</span>
        {[TableShape.Square, TableShape.Round, TableShape.Rectangle].map((shape) => (
          <button
            key={shape}
            className="control-button"
            aria-pressed={settings.shape === shape}
            onClick={() => changeTable({ shape })}
          >
            {SHAPE_LABEL[shape]}
          </button>
        ))}
      </div>

      {inCharge && (
        <div className="control-group">
          <span className="control-label">Seats</span>
          <button
            className="control-button"
            aria-label="Remove a seat"
            disabled={table.seats.length <= seated}
            onClick={() => changeSeats(-1)}
          >
            −
          </button>
          <span className="control-value">{table.seats.length}</span>
          <button className="control-button" aria-label="Add a seat" onClick={() => changeSeats(1)}>
            +
          </button>
        </div>
      )}

      {!settings.custom && (
        <div className="control-group">
          <span className="control-label">Size</span>
          <button
            className="control-button"
            aria-label="Smaller table"
            disabled={smaller === null}
            onClick={() => changeTable({ sizeFor: smaller })}
          >
            −
          </button>
          <span className="control-value">
            {isRound
              ? `⌀${size.width} ${settings.unit}`
              : `${size.width} × ${size.height} ${settings.unit}`}
          </span>
          <button className="control-button" aria-label="Larger table" onClick={() => changeTable({ sizeFor: larger })}>
            +
          </button>
        </div>
      )}

      <div className="control-group">
        <label className="control-check">
          <input
            type="checkbox"
            checked={settings.custom}
            onChange={(e) => changeTable({ custom: e.target.checked })}
          />
          Custom size
        </label>
        {settings.custom && (
          <>
            {(["in", "cm"] as RealUnit[]).map((u) => (
              <button
                key={u}
                className="control-button"
                aria-pressed={settings.unit === u}
                title={`Author the table in ${u === "in" ? "inches" : "centimetres"}`}
                onClick={() => changeTable({ unit: u })}
              >
                {UNIT_LABEL[u]}
              </button>
            ))}
            {sizeInput("width", isRound ? `Diameter in ${settings.unit}` : `Table width in ${settings.unit}`)}
            {!isRound && (
              <>
                <span className="control-times">×</span>
                {sizeInput("height", `Table length in ${settings.unit}`)}
              </>
            )}
          </>
        )}
      </div>
    </div>
  );

  const tableControls = (
    <div className="table-controls">
      {setupOpen && tableSetup}
      <div className="control-bar">
        <button
          className="control-button control-disclosure"
          aria-expanded={setupOpen}
          onClick={() => dispatch({ type: "local/setupOpen", open: !setupOpen })}
        >
          {setupOpen ? "▾" : "▸"} Table
        </button>
        {table.seats.length > 0 && (
          <div className="control-group">
            <span className="control-label">View from</span>
            {table.seats.map((s: Seat) => (
              <button
                key={s.index}
                className="control-button"
                aria-pressed={s.index === viewSeat}
                onClick={() => dispatch({ type: "local/viewSeat", seat: s.index })}
                title={`${s.index < players ? "Player" : "Seat"} ${s.index + 1}`}
              >
                {s.index + 1}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );

  const rotation = -(table.seats[viewSeat]?.angle ?? 0);
  // Stable identity, so PlayArea only re-fits when the table really changes size.
  const tableFootprint = useMemo(
    () => ({ width: table.width, height: table.height }),
    [table.width, table.height]
  );

  return (
    <DragProvider
      onGrab={handleGrab}
      isHeld={holds}
      onDrop={handleDrop}
      onCancel={handleCancel}
      onEnd={handleDragEnd}
      onClickCard={clickCard}
    >
      <PlayArea
        ref={playArea}
        rotation={rotation}
        content={tableFootprint}
        fitKey={fitKey}
        overlay={<>{floating}{tableControls}</>}
      >
        {/* Table surface, purely visual */}
        <div
          className={`table-surface table-${table.shape}`}
          data-shape={table.shape}
          style={{ width: table.width, height: table.height }}
        />

        {/* Centre of the table */}
        <div className="shared-zones">
          {renderRows(sharedRows, "shared-zone-row")}
        </div>

        {table.seats.map((seat) => (
          <div
            key={seat.index}
            className="seat"
            data-seat={seat.index}
            /* The drag layer reads this to orient the ghost. */
            data-angle={seat.angle}
            style={seatStyles[seat.index]}
          >
            <div className="seat-on-table">
              {renderRows(seatRows[seat.index].onTable, "player-zone-row", `${seat.index}-on-`)}
            </div>
            <div className="seat-off-table">
              {renderRows(seatRows[seat.index].offTable, "player-zone-row", `${seat.index}-off-`)}
              <div className="seat-label">{seat.index < players ? "Player" : "Seat"} {seat.index + 1}</div>
            </div>
          </div>
        ))}

        {/* The shared area is the canvas itself; array order is stacking order */}
        {(zones[SHARED_AREA] ?? NO_CARDS).map((entry) => {
          const card = catalogue.get(entry.card);
          // Held cards are drawn by Presence, following whoever has them.
          return card && !held[entry.instanceId] && (
            <div
              key={entry.instanceId}
              className="area-card"
              /* x/y is the card centre, so pull back by half its own size */
              style={{ transform: `translate(-50%, -50%) translate(${entry.x ?? 0}px, ${entry.y ?? 0}px)` }}
            >
              <Card
                card={card}
                state={entry}
                onRotateBy={turnOnClick}
                active={entry.instanceId === activeCardId}
                onHover={hoverCard}
                onUnhover={unhoverCard}
              />
            </div>
          );
        })}
      </PlayArea>
      <Presence playArea={playArea} carry={carry} catalogue={catalogue} />
    </DragProvider>
  );
}

export default Page;
