"use client";

import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";

const useIsomorphicLayoutEffect =
  typeof window === "undefined" ? useEffect : useLayoutEffect;

export interface AppHeaderTitleOverride {
  title?: string;
  subtitle?: string;
}

interface AppHeaderSlots {
  left: HTMLDivElement | null;
  actions: HTMLDivElement | null;
}

interface AppHeaderContextValue {
  slots: AppHeaderSlots;
  setTitleOverride: (value: AppHeaderTitleOverride | null) => void;
}

const EMPTY_SLOTS: AppHeaderSlots = { left: null, actions: null };

export const AppHeaderContext = createContext<AppHeaderContextValue>({
  slots: EMPTY_SLOTS,
  setTitleOverride: () => {},
});

/**
 * Remplace temporairement le titre (et éventuellement le sous-titre) de
 * l'unique barre supérieure de l'application, par exemple pour afficher le nom
 * de la conversation ouverte. Le titre par défaut de la route est restauré au
 * démontage du composant.
 */
export function useAppHeaderTitle(override: AppHeaderTitleOverride | null) {
  const { setTitleOverride } = useContext(AppHeaderContext);
  const title = override?.title?.trim() || undefined;
  const subtitle = override?.subtitle?.trim() || undefined;

  useIsomorphicLayoutEffect(() => {
    setTitleOverride(title || subtitle ? { title, subtitle } : null);
  }, [setTitleOverride, title, subtitle]);

  useIsomorphicLayoutEffect(
    () => () => setTitleOverride(null),
    [setTitleOverride],
  );
}

/**
 * Rend ses enfants (bouton retour, actions de la page…) directement dans
 * l'unique barre supérieure, via un portail React.
 */
export function AppHeaderSlot({
  name,
  children,
}: {
  name: keyof AppHeaderSlots;
  children: ReactNode;
}) {
  const { slots } = useContext(AppHeaderContext);
  const target = slots[name];
  if (!target) return null;
  return createPortal(children, target);
}
