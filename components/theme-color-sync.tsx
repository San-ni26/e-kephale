"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { useTheme } from "next-themes";

/**
 * Aligne la couleur de la barre d'état (meta theme-color) sur le fond réel de
 * l'écran courant. En PWA installée, iOS 26/27 colore la zone système avec
 * cette valeur : sans cela, le reel noir ou la carte claire pourraient
 * afficher une bande de la couleur du thème (blanc ou noir) en haut.
 */
export function ThemeColorSync() {
  const pathname = usePathname();
  const { resolvedTheme } = useTheme();

  useEffect(() => {
    const dark = resolvedTheme === "dark";
    let color = dark ? "#0a0a0a" : "#ffffff";

    if (pathname === "/") {
      color = "#000000";
    } else if (pathname === "/carte") {
      color = dark ? "#c0bdb9" : "#f2efe9";
    }

    document
      .querySelectorAll('meta[name="theme-color"]')
      .forEach((meta) => meta.setAttribute("content", color));
  }, [pathname, resolvedTheme]);

  return null;
}
