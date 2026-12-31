import type { Metadata } from "next";

import { DeliveryPage } from "@/components/delivery/delivery-page";

export const metadata: Metadata = {
  title: "Espace livreur",
};

// Shell authentifié côté client : le segment est volontairement absent du rendu SSR.
export const instant = false;

export default function LivraisonRoute() {
  return <DeliveryPage />;
}
