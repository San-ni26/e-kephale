import type { Metadata } from "next";

import { MapPage } from "@/components/map/map-page";

export const metadata: Metadata = {
  title: "Carte",
};

// Shell authentifié côté client : le segment est volontairement absent du rendu SSR.
export const instant = false;

export default function CartePage() {
  return <MapPage />;
}
