import type { Metadata } from "next";

import { Feed } from "@/components/feed/feed";

export const metadata: Metadata = {
  title: "Accueil",
};

// Shell authentifié côté client : le segment est volontairement absent du rendu SSR.
export const instant = false;

export default function HomePage() {
  return <Feed />;
}
