"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  type ReactNode,
} from "react";

interface AppNavContextValue {
  setMobileHidden: (hidden: boolean) => void;
}

const NOOP = () => {};

export const AppNavContext = createContext<AppNavContextValue>({
  setMobileHidden: NOOP,
});

/**
 * Masque temporairement la barre de navigation flottante sur mobile (et
 * uniquement sur mobile), par exemple pendant une discussion afin que la
 * barre ne remonte pas avec le bloc de saisie quand le clavier s'ouvre.
 * Sur ordinateur, la navigation reste dans le flux et n'est pas masquée.
 */
export function useHideMobileNav(hidden: boolean) {
  const { setMobileHidden } = useContext(AppNavContext);

  useEffect(() => {
    setMobileHidden(hidden);
    return () => setMobileHidden(false);
  }, [hidden, setMobileHidden]);
}

export function AppNavProvider({
  setMobileHidden,
  children,
}: {
  setMobileHidden: (hidden: boolean) => void;
  children: ReactNode;
}) {
  const value = useMemo(() => ({ setMobileHidden }), [setMobileHidden]);
  return (
    <AppNavContext.Provider value={value}>{children}</AppNavContext.Provider>
  );
}
