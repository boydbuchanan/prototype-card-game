import React, { useEffect } from "react";
import { useDragLayer } from "components/Game/drag";
import "./Card.css";
import CardTemplateContent from "components/Game/CardTemplate";
import { useTemplates } from "components/Game/TemplateContext";
import { BoardCard, CardData } from "types";

interface CardProps {
  /** The definition: what is printed on it. */
  card: CardData;
  /** This instance. Its id, rotation and face live here, not in the component. */
  state: BoardCard;
  children?: React.ReactNode;
  /** Rotation is expressed as a delta so the board owns the absolute angle. */
  onRotateBy?: (cardId: string, delta: number) => void;
  /** Whether the pointer is currently over this card. */
  active?: boolean;
  onHover?: (cardId: string) => void;
  onUnhover?: (cardId: string) => void;
}

/**
 * A card is driven entirely by the pointer: drag to move, left click to turn it
 * one way, right click the other, Ctrl/Cmd + click to flip. Left click and the
 * flip are handled by the drag layer, which owns the pointer during a press.
 */
const Card: React.FC<CardProps> = ({ card, state, children, onRotateBy, active, onHover, onUnhover }) => {
  const templates = useTemplates();
  const template = templates?.templates?.[card.cardType] ?? templates?.templates?.default;

  // Rotation and face are board state, so they survive a move between zones.
  const { instanceId, rotation, faceUp: isFaceUp } = state;
  const upright = rotation % 180 === 0;

  const { beginDrag } = useDragLayer();

  // A card taken from under a still pointer sends no mouseleave; say so as it goes.
  useEffect(() => () => onUnhover?.(instanceId), [instanceId, onUnhover]);

  const handleContextMenu = (event: React.MouseEvent) => {
    event.preventDefault();
    // On macOS a Ctrl+click raises this as well as a normal click; that gesture
    // is the flip, so leave it to the click handler rather than also turning.
    if (event.ctrlKey || event.metaKey) return;
    onRotateBy?.(instanceId, 90);
  };

  return (
    <div
      className={`card-container ${upright ? "" : "card-sideways"}`}
      data-instance-id={instanceId}
      data-rotation={rotation}
      data-state={active ? "active" : undefined}
      onPointerDown={(e) => beginDrag(e, instanceId)}
      onContextMenu={handleContextMenu}
      onMouseEnter={() => onHover?.(instanceId)}
      onMouseLeave={() => onUnhover?.(instanceId)}
    >
      <div
        className={`card ${isFaceUp ? "" : "card-back"}`}
        style={{ transform: `rotate(${rotation}deg)` }}
      >
        {children}
        {isFaceUp && template && templates ? (
          <CardTemplateContent card={card} template={template} templates={templates} />
        ) : (
          <div className="card-back-content"></div>
        )}
      </div>
    </div>
  );
};

// Every prop is stable except `state`, which the board replaces only for the card
// that actually changed — so one rotation re-renders one card, not the whole table.
export default React.memo(Card);
