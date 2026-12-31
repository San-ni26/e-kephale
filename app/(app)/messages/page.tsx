import type { Metadata } from "next";

import { MessagesPage } from "@/components/messages/messages-page";

export const metadata: Metadata = {
  title: "Messages",
};

// Shell authentifié côté client : le segment est volontairement absent du rendu SSR.
export const instant = false;

export default function MessagesRoute() {
  return <MessagesPage />;
}
