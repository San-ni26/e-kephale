import type { Metadata } from "next";

import { OrdersPage } from "@/components/orders/orders-page";

export const metadata: Metadata = {
  title: "Mes commandes",
};

// Shell authentifié côté client : le segment est volontairement absent du rendu SSR.
export const instant = false;

export default function CommandesRoute() {
  return <OrdersPage />;
}
