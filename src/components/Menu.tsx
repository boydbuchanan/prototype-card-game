import React, { useEffect, useRef, useState } from 'react';

/**
 * A header drop-down. The panel stays mounted while closed (just hidden) so the
 * file inputs inside it survive: a picked file fires `change` after the menu has
 * already closed.
 */
export const Menu: React.FC<{
  label: string;
  children: (close: () => void) => React.ReactNode;
}> = ({ label, children }) => {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className="menu" ref={root}>
      <button
        className="nav-button menu-button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        {label} <span aria-hidden="true">▾</span>
      </button>
      <div className="menu-panel" role="menu" hidden={!open}>
        {children(() => setOpen(false))}
      </div>
    </div>
  );
};

export const MenuItem: React.FC<{
  onClick: () => void;
  checked?: boolean;
  children: React.ReactNode;
}> = ({ onClick, checked, children }) => (
  <button className="menu-item" role="menuitem" onClick={onClick}>
    <span className="menu-check" aria-hidden="true">{checked ? '✓' : ''}</span>
    {children}
  </button>
);
