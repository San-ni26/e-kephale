import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "e-Kephale",
    short_name: "e-Kephale",
    description:
      "e-Kephale — reels de vos commerces, carte des bonnes adresses, panier, commandes livrées et messagerie directe, près de chez vous.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#ffffff",
    theme_color: "transparent",
    lang: "fr",
    dir: "ltr",
    categories: ["social", "shopping", "lifestyle"],
    icons: [
      {
        src: "/icons/icon-192x192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512x512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-maskable-512x512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: "/icons/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "any",
      },
    ],
    shortcuts: [
      {
        name: "Accueil — reels",
        short_name: "Accueil",
        description: "Parcourir le fil de reels",
        url: "/",
        icons: [{ src: "/icons/icon-192x192.png", sizes: "192x192" }],
      },
      {
        name: "Carte des commerces",
        short_name: "Carte",
        description: "Voir les commerces sur la carte",
        url: "/carte",
        icons: [{ src: "/icons/icon-192x192.png", sizes: "192x192" }],
      },
      {
        name: "Panier",
        short_name: "Panier",
        description: "Voir mon panier et commander",
        url: "/panier",
        icons: [{ src: "/icons/icon-192x192.png", sizes: "192x192" }],
      },
      {
        name: "Messages",
        short_name: "Messages",
        description: "Ouvrir mes discussions",
        url: "/messages",
        icons: [{ src: "/icons/icon-192x192.png", sizes: "192x192" }],
      },
      {
        name: "Profil",
        short_name: "Profil",
        description: "Voir mon profil et mes vidéos",
        url: "/profil",
        icons: [{ src: "/icons/icon-192x192.png", sizes: "192x192" }],
      },
    ],
  };
}
