import React, { createContext, useContext, useSyncExternalStore } from "react";
import { RoomInfo, Session } from "net/session";

const SessionContext = createContext<Session | null>(null);

export const SessionProvider: React.FC<{ session: Session; children: React.ReactNode }> = ({
  session, children,
}) => <SessionContext.Provider value={session}>{children}</SessionContext.Provider>;

export function useSession(): Session {
  const session = useContext(SessionContext);
  if (!session) throw new Error("useSession must be used inside a SessionProvider");
  return session;
}

/** Whether this player may replace the game: alone, or as the room's host. */
export function useInCharge(): boolean {
  const { status, hostId, selfId } = useRoom();
  return status === "solo" || hostId === selfId;
}

/** The room as it stands: whether we are in one, who is host, who else is here. */
export function useRoom(): RoomInfo {
  const session = useSession();
  return useSyncExternalStore(session.subscribe, session.getInfo);
}
