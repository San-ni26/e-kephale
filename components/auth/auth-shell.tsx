import type { ReactNode } from "react";
import { Clapperboard, MapPin, MessageCircle, ShieldCheck } from "lucide-react";

import { ThemeToggle } from "@/components/theme-toggle";

const highlights = [
  {
    icon: Clapperboard,
    title: "Reels de vos commerces",
    text: "Découvrez les adresses et les créateurs qui font bouger votre ville.",
  },
  {
    icon: MapPin,
    title: "Carte interactive",
    text: "Repérez les commerces autour de vous et contactez-les en un geste.",
  },
  {
    icon: MessageCircle,
    title: "Discussions directes",
    text: "Échangez avec les commerçants sans quitter l'application.",
  },
];

export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-dvh bg-background lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative hidden overflow-hidden bg-primary p-10 text-primary-foreground lg:flex lg:flex-col lg:justify-between xl:p-14">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.08] [background-image:radial-gradient(circle_at_1px_1px,currentColor_1px,transparent_0)] [background-size:22px_22px]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 -top-24 size-96 rounded-full border border-primary-foreground/15"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-32 -left-20 size-[28rem] rounded-full bg-primary-foreground/[0.04]"
        />

        <div className="relative flex items-center gap-2.5">
          <span className="flex size-9 items-center justify-center rounded-lg bg-primary-foreground text-sm font-bold tracking-tight text-primary">
            eK
          </span>
          <span className="text-sm font-semibold tracking-tight">e-Kephale</span>
        </div>

        <div className="relative max-w-lg py-12">
          <p className="font-mono text-[11px] uppercase tracking-[0.28em] text-primary-foreground/85">
            Le fil local, en mouvement
          </p>
          <h2 className="mt-5 text-4xl font-semibold leading-[1.08] tracking-tight xl:text-5xl">
            Partagez, découvrez, échangez — près de chez vous.
          </h2>
          <p className="mt-5 max-w-md text-sm leading-7 text-primary-foreground/90">
            e-Kephale réunit les reels de vos commerces, une carte des bonnes
            adresses et une messagerie directe dans une seule application.
          </p>

          <ul className="mt-10 space-y-5">
            {highlights.map((item) => {
              const Icon = item.icon;
              return (
                <li key={item.title} className="flex gap-3.5">
                  <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg border border-primary-foreground/15 bg-primary-foreground/[0.06]">
                    <Icon className="size-4" />
                  </span>
                  <div>
                    <p className="text-sm font-medium">{item.title}</p>
                    <p className="mt-0.5 text-xs leading-5 text-primary-foreground/85">
                      {item.text}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>

        <div className="relative flex items-center gap-2 text-xs text-primary-foreground/85">
          <ShieldCheck className="size-4" />
          Sessions chiffrées, mots de passe protégés, PWA installable.
        </div>
      </aside>

      <main className="relative flex flex-col bg-background" style={{ height: "100dvh" }}>
        <div className="flex items-center justify-between p-4 sm:p-6 lg:justify-end">
          <span className="flex items-center gap-2.5 lg:hidden">
            <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-xs font-bold tracking-tight text-primary-foreground">
              eK
            </span>
            <span className="text-sm font-semibold tracking-tight">e-Kephale</span>
          </span>
          <ThemeToggle />
        </div>

        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-5 pb-10 sm:px-8">
          {children}
        </div>

        <p className="px-5 pb-6 text-center text-[11px] text-muted-foreground sm:px-8">
          © 2026 e-Kephale · Application sécurisée
        </p>
      </main>
    </div>
  );
}
