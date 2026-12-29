import React, { RefObject, useEffect, useMemo, useReducer } from "react";
import Card from "components/Board/Card";
import { PlayAreaHandle } from "components/Board/PlayArea";
import { SHARED_AREA } from "components/Game/scenario";
import { useRoom, useSession } from "net/SessionContext";
import { CarriedCard } from "net/session";
import { useSelector } from "store/StoreContext";
import { CardData } from "types";
import "./Presence.css";

export type Carry = CarriedCard;

interface PresenceProps {
  playArea: RefObject<PlayAreaHandle | null>;
  /** What this player is carrying, reported with their pointer. */
  carry: RefObject<Carry | null>;
  catalogue: Map<string, CardData>;
}

/**
 * Other players' pointers, and every card in someone's hand, this player's own
 * included: a held card is drawn here, following its holder, not where it was dropped.
 * It lives above the canvas but is placed by canvas coordinates, so everyone sees it
 * on the same spot of the table whichever seat they look from.
 */
const Presence: React.FC<PresenceProps> = ({ playArea, carry, catalogue }) => {
  const session = useSession();
  const { peers, selfId } = useRoom();
  const held = useSelector((s) => s.held);
  const shared = useSelector((s) => s.game.zones[SHARED_AREA]);
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const people = useMemo(() => new Map(peers.map((p) => [p.id, p])), [peers]);

  useEffect(() => session.subscribeCursors(redraw), [session]);

  useEffect(() => {
    const move = (e: PointerEvent) => {
      const at = playArea.current?.toCanvas(e.clientX, e.clientY);
      if (at) session.setCursor({ ...at, card: carry.current ?? undefined });
    };
    // Panning and zooming move the table under pointers that have not moved.
    window.addEventListener("pointermove", move);
    window.addEventListener("wheel", redraw, { passive: true });
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("wheel", redraw);
    };
  }, [session, playArea, carry]);

  const area = playArea.current;
  if (!area) return null;
  const { zoom, rotation } = area.getView();
  /** A card is part of the table, so it turns and scales with it. A pointer is not. */
  const onTable = (x: number, y: number) => {
    const at = area.toScreen(x, y);
    return `translate(${at.x}px, ${at.y}px) translate(-50%, -50%) rotate(${rotation}deg) scale(${zoom})`;
  };
  /** A width in screen pixels, for something drawn inside the table's scale. */
  const onScreen = (px: number) => `${px / zoom}px`;

  return (
    <div className="presence" aria-hidden="true">
      {Object.entries(held).map(([cardId, by]) => {
        const cursor = session.cursors.get(by);
        const entry = shared?.find((c) => c.instanceId === cardId);
        const card = entry && catalogue.get(entry.card);
        if (!card || !entry || cursor?.card?.id !== cardId) return null;
        const holder = by === selfId ? undefined : people.get(by)?.colour;
        return (
          <div
            key={cardId}
            className="presence-card"
            style={{
              transform: onTable(cursor.x + cursor.card.dx, cursor.y + cursor.card.dy),
              ...(holder && {
                outline: `${onScreen(3)} solid ${holder}`, // scale outline by zoom
              }),
            }}
          >
            <Card card={card} state={entry} />
          </div>
        );
      })}

      {/* Pointers last, so a card in hand never covers the arrow carrying it */}
      {Array.from(session.cursors).map(([id, cursor]) => {
        const who = people.get(id);
        if (id === selfId || !who) return null;
        const at = area.toScreen(cursor.x, cursor.y);
        return (
          <div
            key={id}
            className="presence-cursor"
            style={{ transform: `translate(${at.x}px, ${at.y}px)`, color: who.colour }}
          >
            <svg className="presence-pointer" width="24" height="30" viewBox="0 0 24 30">
              
              <path d="M20.8,9.4,4.87,2.18A2,2,0,0,0,2.18,4.87h0L9.4,20.8A2,2,0,0,0,11.27,22h.25a2.26,2.26,0,0,0,2-1.8l1.13-5.58,5.58-1.13a2.26,2.26,0,0,0,1.8-2A2,2,0,0,0,20.8,9.4Z"/>
            </svg>
            <span className="presence-label">Player {who.number}</span>
          </div>
        );
      })}
    </div>
  );
};

export default Presence;
