import React, { createContext, useContext, useSyncExternalStore } from "react";
import { GameStore, State } from "store/game";

const StoreContext = createContext<GameStore | null>(null);

export const StoreProvider: React.FC<{ store: GameStore; children: React.ReactNode }> = ({
  store, children,
}) => <StoreContext.Provider value={store}>{children}</StoreContext.Provider>;

export function useStore(): GameStore {
  const store = useContext(StoreContext);
  if (!store) throw new Error("useStore must be used inside a StoreProvider");
  return store;
}

/** Re-renders only when what `select` picks has changed, so it must return a part of the state, not a copy. */
export function useSelector<T>(select: (state: State) => T): T {
  const store = useStore();
  return useSyncExternalStore(store.subscribe, () => select(store.getState()));
}
