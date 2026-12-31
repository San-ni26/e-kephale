import type { Metadata } from "next";

import { CommerceListPage } from "@/components/commerce/commerce-list-page";

export const metadata: Metadata = {
  title: "Espace commercial",
};

// Shell authentifié côté client : le segment est volontairement absent du rendu SSR.
export const instant = false;

export default function CommerceRoute() {
  return <CommerceListPage />;
}
