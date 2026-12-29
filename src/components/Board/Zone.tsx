import React, { useEffect, useRef, useState } from "react";
import Card from "./Card";
import "./Zone.css";
import { useZoneTarget } from "components/Game/drag";
import { ZoneInfo } from "components/Game/scenario";
import { CardZoneType } from "enums";
import { BoardCard, CardData } from "types";

/** One entry in the zone's title menu. */
export interface ZoneAction {
  label: string;
  onSelect: () => void;
  disabled?: boolean;
}

interface ZoneProps {
  zone: ZoneInfo;
  /** The zone's cards, in order. */
  cards: BoardCard[];
  catalogue: Map<string, CardData>;
  /** What a right click on a card does. Absent, it does nothing. */
  onRotateBy?: (cardId: string, delta: number) => void;
  activeCardId: string | null;
  onHoverCard?: (cardId: string) => void;
  onUnhoverCard?: (cardId: string) => void;
  /** Actions offered from the zone's title. With none, the title is plain text. */
  actions?: ZoneAction[];
}

const CLASS_FOR: Record<CardZoneType, string> = {
  [CardZoneType.Stack]: "stack-zone",
  [CardZoneType.Row]: "row-zone",
  [CardZoneType.Column]: "column-zone",
};

/**
 * A zone imposes order on the cards dropped into it — nothing else. It is a drop
 * target by virtue of registering its element; hit-testing happens in the drag
 * layer, in screen space.
 */
const Zone: React.FC<ZoneProps> = ({
  zone, cards, catalogue, onRotateBy, activeCardId, onHoverCard, onUnhoverCard, actions,
}) => {
  const dropRef = useZoneTarget(zone.id);
  const zoneType = zone.type ?? CardZoneType.Row;

  const [menuOpen, setMenuOpen] = useState(false);
  const titleRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menuOpen) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent && e.key !== "Escape") return;
      if (e instanceof PointerEvent && titleRef.current?.contains(e.target as Node)) return;
      setMenuOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [menuOpen]);

  // A stack shows only its top card; rows and columns show everything.
  const shown = zoneType === CardZoneType.Stack ? cards.slice(-1) : cards;

  return (
    <div className={`zone-container text-${zone.textPosition}`}>
      <div className="zone-title" ref={titleRef}>
        {actions?.length ? (
          <>
            <button
              className="zone-text zone-menu-button"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((open) => !open)}
            >
              {zone.name || zone.id}
              <span className="zone-menu-caret" aria-hidden="true">▾</span>
            </button>
            {menuOpen && (
              <div className="zone-menu" role="menu">
                {actions.map((action) => (
                  <button
                    key={action.label}
                    role="menuitem"
                    disabled={action.disabled}
                    onClick={() => { setMenuOpen(false); action.onSelect(); }}
                  >
                    {action.label}
                  </button>
                ))}
              </div>
            )}
          </>
        ) : (
          <div className="zone-text">{zone.name || zone.id}</div>
        )}
      </div>
      <div
        ref={dropRef}
        className={`zone-drop ${CLASS_FOR[zoneType] ?? "row-zone"}`}
        data-zone={zone.id}
        data-axis={zoneType === CardZoneType.Column ? "column" : "row"}
        data-stack={zoneType === CardZoneType.Stack ? "true" : undefined}
      >
        {shown.map((entry) => {
          const card = catalogue.get(entry.card);
          return card && (
            <Card
              key={entry.instanceId}
              card={card}
              state={entry}
              onRotateBy={onRotateBy}
              active={entry.instanceId === activeCardId}
              onHover={onHoverCard}
              onUnhover={onUnhoverCard}
            />
          );
        })}
      </div>
    </div>
  );
};

export default Zone;
