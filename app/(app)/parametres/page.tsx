import type { Metadata } from "next";

import { SettingsPage } from "@/components/settings/settings-page";

export const metadata: Metadata = {
  title: "Paramètres",
};

// Shell authentifié côté client : le segment est volontairement absent du rendu SSR.
export const instant = false;

export default function ParametresRoute() {
  return <SettingsPage />;
}
