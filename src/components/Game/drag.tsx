import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef } from "react";

export interface DropTarget {
  /** Zone id, or null for a drop on the canvas, which is the shared area. */
  zone: string | null;
  /** Insert position within a Row/Column zone. Omitted means append. */
  index?: number;
  /** Screen coordinates of the card's CENTRE at release. */
  clientX: number;
  clientY: number;
}

/** A card picked up: the pointer, and how far it is from the card's centre on screen. */
export interface Grab {
  clientX: number;
  clientY: number;
  offX: number;
  offY: number;
}

export interface DragHandlers {
  /** A press has become a drag. False refuses it. */
  onGrab: (cardId: string, grab: Grab) => boolean;
  /** Whether a card we grabbed is still ours. */
  isHeld: (cardId: string) => boolean;
  onDrop: (cardId: string, target: DropTarget) => void;
  /** The drag stopped without a drop; the card stays where it is. */
  onCancel: (cardId: string, centre: { clientX: number; clientY: number }) => void;
  /** Over, however it ended. */
  onEnd: () => void;
  /** A press that never became a drag. The caller decides what the modifiers mean. */
  onClickCard: (cardId: string, mods: { ctrlKey: boolean; metaKey: boolean }) => void;
}

interface DragSession {
  cardId: string;
  pointerId: number;
  /** Pointer offset from the card's centre at grab time, in screen space. */
  offX: number;
  offY: number;
  /** Where the press began, then where the pointer last was. */
  x: number;
  y: number;
  dragging: boolean;
}

interface DragContextValue {
  registerZone: (id: string, el: HTMLElement | null) => void;
  beginDrag: (e: React.PointerEvent, cardId: string) => void;
}

const DragContext = createContext<DragContextValue | null>(null);

/** Movement in px before a press becomes a drag, so a plain click still rotates. */
const DRAG_THRESHOLD = 4;

export const DragProvider: React.FC<DragHandlers & { children: React.ReactNode }> = ({
  children, ...handlers
}) => {
  const zones = useRef(new Map<string, HTMLElement>());
  const session = useRef<DragSession | null>(null);
  // Read through a ref, so listeners are attached once and a drag survives re-renders.
  const on = useRef<DragHandlers>(handlers);
  on.current = handlers;

  const registerZone = useCallback((id: string, el: HTMLElement | null) => {
    if (el) zones.current.set(id, el);
    else zones.current.delete(id);
  }, []);

  /**
   * Which zone is under the point. Rects are read at release, since a zone
   * resizes as cards leave it. Smallest containing rect wins, so a zone nested
   * inside another still takes the drop.
   */
  const hitTest = useCallback((x: number, y: number): { zone: string | null; index?: number } => {
    let bestId: string | null = null;
    let bestArea = Infinity;
    zones.current.forEach((el, id) => {
      if (!el.isConnected) return;
      const r = el.getBoundingClientRect();
      if (x < r.left || x > r.right || y < r.top || y > r.bottom) return;
      const area = r.width * r.height;
      if (area < bestArea) { bestArea = area; bestId = id; }
    });
    if (bestId === null) return { zone: null };

    const el = zones.current.get(bestId)!;
    // A stack has one visible card and the last entry is the top, so a drop
    // always lands on top — never underneath what is already there.
    if (el.dataset.stack === "true") return { zone: bestId };

    const cards = Array.from(el.querySelectorAll<HTMLElement>(".card-container"));
    const vertical = el.dataset.axis === "column";
    let index = cards.length;
    for (let i = 0; i < cards.length; i++) {
      const r = cards[i].getBoundingClientRect();
      const mid = vertical ? r.top + r.height / 2 : r.left + r.width / 2;
      if ((vertical ? y : x) < mid) { index = i; break; }
    }
    return { zone: bestId, index };
  }, []);

  const finish = useCallback(() => {
    const s = session.current;
    session.current = null;
    if (!s?.dragging) return;
    document.body.classList.remove("card-drag-active");
    on.current.onEnd();
  }, []);

  const cancel = useCallback(() => {
    const s = session.current;
    if (s?.dragging && on.current.isHeld(s.cardId)) {
      on.current.onCancel(s.cardId, { clientX: s.x - s.offX, clientY: s.y - s.offY });
    }
    finish();
  }, [finish]);

  const beginDrag = useCallback((e: React.PointerEvent, cardId: string) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;

    const el = e.currentTarget as HTMLElement;
    const rect = el.getBoundingClientRect();
    session.current = {
      cardId,
      pointerId: e.pointerId,
      offX: e.clientX - (rect.left + rect.width / 2),
      offY: e.clientY - (rect.top + rect.height / 2),
      x: e.clientX,
      y: e.clientY,
      dragging: false,
    };
    try { el.setPointerCapture(e.pointerId); } catch { /* not fatal */ }
  }, []);

  useEffect(() => {
    const move = (e: PointerEvent) => {
      const s = session.current;
      if (!s) return;
      if (!s.dragging) {
        if (Math.hypot(e.clientX - s.x, e.clientY - s.y) < DRAG_THRESHOLD) return;
        const grab = { clientX: e.clientX, clientY: e.clientY, offX: s.offX, offY: s.offY };
        if (!on.current.onGrab(s.cardId, grab)) { session.current = null; return; }
        s.dragging = true;
        document.body.classList.add("card-drag-active");
        // The card has just left its zone, taking its element with it; hold the
        // pointer somewhere that stays.
        try { document.body.setPointerCapture(s.pointerId); } catch { /* not fatal */ }
      } else if (!on.current.isHeld(s.cardId)) {
        return finish(); // someone else got there first, or the game was replaced
      }
      s.x = e.clientX;
      s.y = e.clientY;
    };

    const up = (e: PointerEvent) => {
      const s = session.current;
      if (!s) return;
      if (s.dragging) {
        if (on.current.isHeld(s.cardId)) {
          // Everything is decided at the card's centre — rotation-invariant, unlike
          // a corner, and the same point the drop reports, so the zone choice and
          // the position can never disagree at a zone edge.
          const cx = e.clientX - s.offX;
          const cy = e.clientY - s.offY;
          on.current.onDrop(s.cardId, { ...hitTest(cx, cy), clientX: cx, clientY: cy });
        }
        finish();
      } else {
        session.current = null;
        if (e.button === 0 || e.pointerType !== "mouse") {
          // Pointer capture redirects the click to the capturing element, so the
          // card's own onClick never fires — report it from here instead.
          on.current.onClickCard(s.cardId, { ctrlKey: e.ctrlKey, metaKey: e.metaKey });
        }
      }
    };

    const key = (e: KeyboardEvent) => { if (e.key === "Escape") cancel(); };

    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("blur", cancel);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("blur", cancel);
      window.removeEventListener("keydown", key);
    };
  }, [hitTest, finish, cancel]);

  // Leaving the page mid-drag puts the card down.
  useEffect(() => cancel, [cancel]);

  // Both entries are stable, so the value never changes identity and starting a
  // drag re-renders nothing by itself.
  const value = useMemo(() => ({ registerZone, beginDrag }), [registerZone, beginDrag]);

  return <DragContext.Provider value={value}>{children}</DragContext.Provider>;
};

export function useDragLayer(): DragContextValue {
  const ctx = useContext(DragContext);
  if (!ctx) throw new Error("useDragLayer must be used inside a DragProvider");
  return ctx;
}

/** Registers a zone element as a drop target for as long as it is mounted. */
export function useZoneTarget(id: string) {
  const { registerZone } = useDragLayer();
  return useCallback((el: HTMLDivElement | null) => {
    registerZone(id, el);
  }, [id, registerZone]);
}

export default DragContext;
