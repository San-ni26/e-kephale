import { Suspense } from "react";
import type { Metadata } from "next";

import { ProductPage } from "@/components/shop/product-page";

export const instant = false;

export const metadata: Metadata = {
  title: "Produit",
};

// Shell authentifié côté client : le segment est volontairement absent du rendu SSR.

function PageFallback() {
  return (
    <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
      Chargement du produit…
    </div>
  );
}

async function ProductLoader({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <ProductPage productId={id} />;
}

export default function ProduitRoute({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<PageFallback />}>
      <ProductLoader params={params} />
    </Suspense>
  );
}
