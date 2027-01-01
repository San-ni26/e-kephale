import { Suspense } from "react";
import type { Metadata } from "next";

import { ShopPage } from "@/components/shop/shop-page";

export const instant = false;

export const metadata: Metadata = {
  title: "Boutique",
};

// Shell authentifié côté client : le segment est volontairement absent du rendu SSR.

function PageFallback() {
  return (
    <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
      Chargement de la boutique…
    </div>
  );
}

async function ShopLoader({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <ShopPage businessId={id} />;
}

export default function BoutiqueRoute({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<PageFallback />}>
      <ShopLoader params={params} />
    </Suspense>
  );
}
