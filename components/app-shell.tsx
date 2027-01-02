"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from "react";
import {
  ArrowLeft,
  House,
  Loader2,
  Map as MapIcon,
  MessageCircle,
  ShoppingBag,
  UserRound,
} from "lucide-react";

import { NotificationBell } from "@/components/notifications/notification-bell";
import { PushNotificationPrompt } from "@/components/notifications/push-notification-prompt";
import { Button } from "@/components/ui/button";
import { UserAvatar } from "@/components/user-avatar";
import { detachDevicePushSubscription } from "@/hooks/use-push-notifications";
import {
  AppHeaderContext,
  type AppHeaderTitleOverride,
} from "@/lib/app-header-context";
import { AppNavProvider } from "@/lib/app-nav-context";
import {
  checkAuth,
  readCachedAuthUser,
  writeCachedAuthUser,
} from "@/lib/auth-cache";
import { AuthContext, type AuthContextValue } from "@/lib/auth-context";
import { cartCount, useCart } from "@/lib/cart-store";
import { startRealtime, stopRealtime } from "@/lib/realtime-client";
import type { AuthUser } from "@/lib/types";
import { cn } from "@/lib/utils";

export { useAuth } from "@/lib/auth-context";

const NAV_ITEMS = [
  { href: "/", label: "Accueil", icon: House },
  { href: "/carte", label: "Carte", icon: MapIcon },
  { href: "/panier", label: "Panier", icon: ShoppingBag },
  { href: "/messages", label: "Messages", icon: MessageCircle },
  { href: "/profil", label: "Profil", icon: UserRound },
] as const;

function isActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** Titre contextuel affiché dans l'unique barre supérieure de l'application. */
function getPageTitle(pathname: string): string {
  if (pathname === "/") return "Accueil";
  if (pathname === "/carte") return "Carte";
  if (pathname === "/panier") return "Mon panier";
  if (pathname === "/commandes") return "Mes commandes";
  if (pathname === "/messages") return "Messages";
  if (pathname === "/profil") return "Mon profil";
  if (pathname === "/parametres") return "Paramètres";
  if (pathname === "/livraison") return "Espace livreur";
  if (pathname === "/commerce") return "Espace commercial";
  if (pathname.startsWith("/commerce/")) return "Tableau de bord";
  if (pathname.startsWith("/boutiques/")) return "Boutique";
  if (pathname.startsWith("/produits/")) return "Produit";
  return "e-Kephale";
}

/**
 * Route parente utilisée par le bouton retour du header lorsque l'historique
 * de navigation ne permet pas de revenir en arrière (lien profond, PWA…).
 */
function getBackFallback(pathname: string): string | null {
  if (pathname === "/commandes") return "/panier";
  if (pathname === "/parametres") return "/profil";
  if (pathname === "/livraison") return "/profil";
  if (pathname === "/commerce") return "/profil";
  if (pathname.startsWith("/commerce/")) return "/commerce";
  if (pathname.startsWith("/boutiques/")) return "/carte";
  if (pathname.startsWith("/produits/")) return "/carte";
  return null;
}

function HeaderBackButton({ fallbackHref }: { fallbackHref: string }) {
  const router = useRouter();
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className="shrink-0"
      aria-label="Retour"
      title="Retour"
      onClick={() => {
        if (typeof window === "undefined") return;
        const idx = (window.history.state as { idx?: unknown } | null)?.idx;
        const canGoBack =
          typeof idx === "number" ? idx > 0 : window.history.length > 1;
        if (canGoBack) {
          router.back();
        } else {
          router.push(fallbackHref);
        }
      }}
    >
      <ArrowLeft className="size-5" />
    </Button>
  );
}

function AuthLoading() {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 bg-background">
      <span className="flex size-11 items-center justify-center rounded-xl bg-primary text-sm font-bold tracking-tight text-primary-foreground">
        eK
      </span>
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <Loader2 className="size-3.5 animate-spin" />
        Chargement d&apos;e-Kephale…
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  // La session de l'onglet est réutilisée immédiatement (aucun écran de
  // chargement au rechargement), puis revalidée silencieusement via ETag.
  const [initialUser] = useState<AuthUser | null>(() => readCachedAuthUser());
  const [user, setUserState] = useState<AuthUser | null>(initialUser);
  const [loading, setLoading] = useState(initialUser === null);
  const cart = useCart();
  const cartItems = cartCount(cart);

  const setUser = useCallback<Dispatch<SetStateAction<AuthUser | null>>>(
    (action) => {
      setUserState((current) => {
        const next =
          typeof action === "function"
            ? (action as (prev: AuthUser | null) => AuthUser | null)(current)
            : action;
        if (next !== current) writeCachedAuthUser(next);
        return next;
      });
    },
    [],
  );

  const refresh = useCallback(async () => {
    const result = await checkAuth();
    if (result.status === "authenticated") {
      setUserState(result.user);
      return;
    }
    if (result.status === "unauthenticated") {
      setUserState(null);
      router.replace("/connexion");
    }
    // Serveur injoignable : on conserve la dernière session connue.
  }, [router]);

  useEffect(() => {
    let cancelled = false;

    async function bootstrap() {
      const result = await checkAuth();
      if (cancelled) return;

      if (result.status === "authenticated") {
        setUserState(result.user);
      } else if (result.status === "unauthenticated") {
        setUserState(null);
        // Cookie invalide ou expiré : on coupe aussi les push de cet appareil
        // puis on purge le cookie avant la redirection.
        await detachDevicePushSubscription().catch(() => undefined);
        await fetch("/api/auth/logout", { method: "POST" }).catch(() => undefined);
        if (!cancelled) router.replace("/connexion");
      } else if (!result.user) {
        router.replace("/connexion");
      } else {
        setUserState(result.user);
      }
      if (!cancelled) setLoading(false);
    }

    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, [router]);

  // Un seul flux temps réel par onglet, ouvert pendant toute la session et
  // fermé à la déconnexion.
  const realtimeUserId = user?.id ?? null;
  useEffect(() => {
    if (loading || !realtimeUserId) {
      stopRealtime();
      return;
    }
    startRealtime();
    return () => stopRealtime();
  }, [loading, realtimeUserId]);

  // Quitter l'accueil coupe immédiatement toute vidéo (reels) encore en cours
  // de lecture, même si le navigateur conserve la vue en arrière-plan.
  useEffect(() => {
    if (pathname === "/") return;
    document.querySelectorAll("video").forEach((video) => {
      video.pause();
    });
  }, [pathname]);

  const value = useMemo<AuthContextValue>(
    () => ({ user, setUser, refresh }),
    [user, setUser, refresh],
  );

  const [headerOverride, setHeaderOverride] =
    useState<AppHeaderTitleOverride | null>(null);
  const [mobileNavHidden, setMobileNavHidden] = useState(false);
  const [headerSlots, setHeaderSlots] = useState<{
    left: HTMLDivElement | null;
    actions: HTMLDivElement | null;
  }>({ left: null, actions: null });
  const setHeaderLeftRef = useCallback((node: HTMLDivElement | null) => {
    setHeaderSlots((current) =>
      current.left === node ? current : { ...current, left: node },
    );
  }, []);
  const setHeaderActionsRef = useCallback((node: HTMLDivElement | null) => {
    setHeaderSlots((current) =>
      current.actions === node ? current : { ...current, actions: node },
    );
  }, []);
  const headerContextValue = useMemo(
    () => ({ slots: headerSlots, setTitleOverride: setHeaderOverride }),
    [headerSlots],
  );

  const immersive = pathname === "/" || pathname === "/carte";
  // Sur iOS 27, la barre d'état d'une PWA installée prend la couleur du
  // premier élément fixe plein écran (ici le shell). On lui donne le fond du
  // reel (noir) et celui de la carte pour qu'elle se fonde dans le contenu
  // au lieu de prendre la couleur du thème.
  const immersiveBackground =
    pathname === "/"
      ? "#000000"
      : pathname === "/carte"
        ? "var(--map-edge)"
        : undefined;
  const immersiveKind =
    pathname === "/" ? "reel" : pathname === "/carte" ? "map" : undefined;
  const headerTitle = headerOverride?.title ?? getPageTitle(pathname);
  const headerSubtitle = headerOverride?.subtitle;
  const backFallback = getBackFallback(pathname);

  return (
    <AuthContext.Provider value={value}>
      <AppHeaderContext.Provider value={headerContextValue}>
        <AppNavProvider setMobileHidden={setMobileNavHidden}>
        <div
          className="app-shell flex flex-col bg-background"
          data-immersive={immersiveKind}
          style={
            immersiveBackground
              ? { backgroundColor: immersiveBackground }
              : undefined
          }
        >
          {!immersive && (
            <header className="relative z-40 flex flex-none flex-col border-b border-border/60 bg-background/95 pt-[env(safe-area-inset-top,0px)] backdrop-blur supports-[backdrop-filter]:bg-background/80">
              <div className="flex h-14 items-center gap-1 pl-1 pr-2 sm:gap-1.5 sm:pl-2 sm:pr-3">
                <div
                  ref={setHeaderLeftRef}
                  className="flex shrink-0 items-center empty:hidden"
                />
                {backFallback && <HeaderBackButton fallbackHref={backFallback} />}
                <div className="min-w-0 flex-1 px-1">
                  <h1 className="truncate text-[17px] font-semibold leading-tight tracking-tight">
                    {headerTitle}
                  </h1>
                  {headerSubtitle && (
                    <p className="truncate text-xs leading-tight text-muted-foreground">
                      {headerSubtitle}
                    </p>
                  )}
                </div>
                <div
                  ref={setHeaderActionsRef}
                  className="flex shrink-0 items-center gap-0.5 empty:hidden"
                />
                <NotificationBell />
              </div>
            </header>
          )}
          <main className="relative min-h-0 flex-1 overflow-y-auto overflow-x-hidden lg:overflow-auto">
            {loading || !user ? <AuthLoading /> : children}
          </main>

          {/* Sur mobile, la navigation flotte au-dessus du contenu (style
              WhatsApp actuel) : le reel et la carte occupent tout l'écran
              derrière elle et les pages scrollables amènent leur contenu
              derrière la pilule grâce à `.app-page-bottom`. Sur ordinateur,
              elle reste dans le flux. */}
          <nav
            aria-label="Navigation principale"
            className={cn(
              "pointer-events-none absolute inset-x-0 bottom-0 z-50 px-3 pb-[max(env(safe-area-inset-bottom,0px),0.5rem)] lg:static lg:z-auto lg:flex-none lg:px-0 lg:pb-0 lg:pt-1",
              mobileNavHidden && "max-lg:hidden",
            )}
          >
            <ul className="pointer-events-auto mx-auto flex w-full max-w-md items-stretch gap-1 rounded-full border border-border/60 bg-background/80 p-1.5 shadow-[0_10px_30px_-8px_rgba(0,0,0,0.35)] backdrop-blur-2xl supports-[backdrop-filter]:bg-background/70 lg:w-fit lg:max-w-none lg:items-center lg:justify-center lg:gap-1 lg:border-border/70 lg:bg-background/95 lg:p-1.5 lg:pb-1.5 lg:shadow-lg lg:shadow-black/5">
              {NAV_ITEMS.map((item) => {
                const active = isActive(pathname, item.href);
                const Icon = item.icon;
                return (
                  <li key={item.href} className="flex-1 lg:flex-none">
                    <Link
                      href={item.href}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "group flex h-12 flex-col items-center justify-center gap-0.5 rounded-full px-1.5 text-[10px] font-medium transition-colors focus:outline-none lg:h-auto lg:flex-row lg:gap-2 lg:px-4 lg:py-1.5 lg:text-sm",
                        active
                          ? "text-foreground"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      <span
                        className={cn(
                          "relative flex h-7 min-w-12 items-center justify-center rounded-full transition-colors lg:min-w-7",
                          active
                            ? "bg-primary/15 text-primary"
                            : "bg-transparent text-muted-foreground group-hover:bg-muted",
                        )}
                      >
                        {item.href === "/profil" ? (
                          <UserAvatar
                            name={user?.name ?? user?.email}
                            src={user?.profileImageUrl}
                            className={cn(
                              "size-6 text-[10px]",
                              active ? "" : "bg-muted text-foreground",
                            )}
                          />
                        ) : (
                          <Icon
                            className="size-[18px]"
                            strokeWidth={active ? 2.3 : 1.9}
                          />
                        )}
                        {item.href === "/panier" && cartItems > 0 && (
                          <span
                            className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[9px] font-bold leading-none text-primary-foreground ring-2 ring-background"
                            aria-label={`${cartItems} article${cartItems > 1 ? "s" : ""} dans le panier`}
                          >
                            {cartItems > 99 ? "99+" : cartItems}
                          </span>
                        )}
                      </span>
                      <span
                        className={cn(
                          "leading-none",
                          active && "font-semibold",
                        )}
                      >
                        {item.label}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>

          {user && !loading && (
            <div className={cn(mobileNavHidden && "max-lg:hidden")}>
              <PushNotificationPrompt />
            </div>
          )}
        </div>
        </AppNavProvider>
      </AppHeaderContext.Provider>
    </AuthContext.Provider>
  );
}
