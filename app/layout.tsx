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
    // Barre d'état transparente : sur l'accueil (reel) et la carte, le contenu
    // passe derrière les informations système (heure, batterie, réseau) et
    // reste visible jusqu'au bord supérieur de l'écran. Les contrôles des
    // pages réservent env(safe-area-inset-top) pour rester lisibles.
    // iOS ne lit cette balise qu'à l'installation : supprimer puis ré-ajouter
    // l'icône sur l'écran d'accueil pour en bénéficier.
    statusBarStyle: "black-translucent",
    title: "e-Kephale",
  },
  formatDetection: {
    telephone: false,
  },
};

export const viewport: Viewport = {
  themeColor: "transparent",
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

// En PWA installée sur iOS 26/27, le viewport exclut la safe-area basse
// (~34 px) quand la barre d'état est translucide : innerHeight est plus petit
// que la hauteur physique de l'écran, ce qui laisse une bande noire sous la
// barre de navigation. On mesure l'écart et on expose la hauteur physique
// dans --app-height pour que le shell remplisse tout l'écran.
const PWA_VIEWPORT_SCRIPT = `(function(){try{var standalone=window.navigator.standalone===true||(window.matchMedia&&window.matchMedia("(display-mode: standalone)").matches);if(!standalone)return;var root=document.documentElement;function sync(){var sw=window.screen?window.screen.width:0,sh=window.screen?window.screen.height:0;var portrait=window.innerHeight>=window.innerWidth;var physical=portrait?Math.max(sw,sh):Math.min(sw,sh);var inner=window.innerHeight;var diff=physical-inner;if(diff>0&&diff<=160){root.style.setProperty("--app-height",physical+"px");}else{root.style.removeProperty("--app-height");}}sync();window.addEventListener("resize",sync);window.addEventListener("orientationchange",sync);window.addEventListener("pageshow",sync);document.addEventListener("visibilitychange",sync);document.addEventListener("DOMContentLoaded",sync);window.addEventListener("load",sync);setTimeout(sync,50);setTimeout(sync,300);}catch(e){}})();`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="fr"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: PWA_VIEWPORT_SCRIPT }} />
      </head>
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
