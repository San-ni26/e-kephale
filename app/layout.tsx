import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";

import "./globals.css";

import { PwaRegister } from "@/components/pwa-register";
import { ThemeProvider } from "@/components/theme-provider";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { initializeServices } from "@/lib/init";

// Initialiser les services au chargement du module
initializeServices();

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  applicationName: "e-Kephale",
  title: {
    default: "e-Kephale",
    template: "%s · e-Kephale",
  },
  description:
    "e-Kephale — reels de vos commerces, carte des bonnes adresses et messagerie directe, près de chez vous.",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/icons/icon-192x192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512x512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [
      { url: "/icons/icon-192x192.png", sizes: "192x192", type: "image/png" },
    ],
  },
  appleWebApp: {
    capable: true,
    // Sur iOS 26/27, `black-translucent` fait dessiner par le système une
    // bande sous la barre de navigation (~62 px, inaccessible au DOM) et
    // raccourcit la page. Une barre d'état opaque supprime cette bande et
    // laisse la page occuper tout l'écran jusqu'au bord bas.
    // iOS ne lit cette balise qu'à l'installation : il faut supprimer puis
    // ré-ajouter l'icône sur l'écran d'accueil pour en bénéficier.
    statusBarStyle: "default",
    title: "e-Kephale",
  },
  formatDetection: {
    telephone: false,
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0a0a0a" },
  ],
  width: "device-width",
  initialScale: 1,
  minimumScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  // Lorsque le clavier virtuel s'ouvre (messagerie), la mise en page se
  // redimensionne au lieu que la barre de navigation recouvre le champ.
  interactiveWidget: "resizes-content",
  colorScheme: "light dark",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="fr"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col">
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
        >
          <TooltipProvider>{children}</TooltipProvider>
          <Toaster />
        </ThemeProvider>
        <PwaRegister />
      </body>
    </html>
  );
}
