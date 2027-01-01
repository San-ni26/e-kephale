"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from "react";
import {
  House,
  Loader2,
  Map as MapIcon,
  MessageCircle,
  ShoppingBag,
  UserRound,
} from "lucide-react";

import { NotificationBell } from "@/components/notifications/notification-bell";
import { PushNotificationPrompt } from "@/components/notifications/push-notification-prompt";
import { UserAvatar } from "@/components/user-avatar";
import {
  checkAuth,
  readCachedAuthUser,
  writeCachedAuthUser,
} from "@/lib/auth-cache";
import { cartCount, useCart } from "@/lib/cart-store";
import type { AuthUser } from "@/lib/types";
import { cn } from "@/lib/utils";

interface AuthContextValue {
  user: AuthUser | null;
  setUser: Dispatch<SetStateAction<AuthUser | null>>;
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth doit être utilisé dans <AppShell>.");
  }
  return context;
}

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

function AuthLoading() {
  return (
    <div className="flex h-dvh flex-col items-center justify-center gap-3 bg-background">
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
        // Cookie invalide ou expiré : on le purge avant la redirection.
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

  if (loading || !user) {
    return <AuthLoading />;
  }

  // Accueil et carte occupent tout l'écran : la vidéo et la carte vont jusqu'au
  // bord supérieur (derrière la barre d'état du téléphone) et leurs contrôles
  // respectent `safe-area-inset-top`. Les autres écrans réservent cette marge
  // pour que leur contenu reste sous les informations système.
  const immersive = pathname === "/" || pathname === "/carte";

  return (
    <AuthContext.Provider value={value}>
      <div
        className={cn(
          "relative flex h-dvh flex-col overflow-hidden bg-background",
          !immersive && "pt-[env(safe-area-inset-top)]",
        )}
      >
        {!immersive && (
          <header className="sticky top-0 z-40 flex h-14 items-center justify-between border-b bg-background/95 px-4 backdrop-blur supports-[backdrop-filter]:bg-background/60">
            <Link href="/" className="flex items-center gap-2">
              <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-xs font-bold text-primary-foreground">
                eK
              </span>
              <span className="text-lg font-semibold">e-Kephale</span>
            </Link>
            <NotificationBell />
          </header>
        )}
        <main className="relative min-h-0 flex-1 overflow-hidden">{children}</main>

        <nav
          aria-label="Navigation principale"
          className="relative z-50 shrink-0 border-t border-border bg-background pb-2 lg:border-t-0 lg:bg-transparent lg:pb-4 lg:pt-1"
        >
          <ul className="mx-auto flex h-14 max-w-2xl items-stretch justify-around px-2 lg:h-auto lg:w-fit lg:items-center lg:gap-1 lg:rounded-full lg:border lg:border-border/70 lg:bg-background/95 lg:p-1.5 lg:shadow-lg lg:shadow-black/5">
            {NAV_ITEMS.map((item) => {
              const active = isActive(pathname, item.href);
              const Icon = item.icon;
              return (
                <li key={item.href} className="flex-1 lg:flex-none">
                  <Link
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "group flex h-full flex-col items-center justify-center gap-0.5 rounded-xl px-2 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:h-auto lg:flex-row lg:gap-2 lg:rounded-full lg:px-4 lg:py-1.5 lg:text-sm",
                      active
                        ? "text-foreground"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <span
                      className={cn(
                        "relative flex size-8 items-center justify-center rounded-full transition-colors",
                        active
                          ? "bg-primary text-primary-foreground"
                          : "bg-transparent text-muted-foreground group-hover:bg-muted",
                      )}
                    >
                      {item.href === "/profil" ? (
                        <UserAvatar
                          name={user?.name ?? user?.email}
                          src={user?.profileImageUrl}
                          className={cn(
                            "size-7 text-[10px]",
                            active
                              ? "ring-2 ring-background"
                              : "bg-muted text-foreground",
                          )}
                        />
                      ) : (
                        <Icon className="size-[18px]" strokeWidth={active ? 2.4 : 1.9} />
                      )}
                      {item.href === "/panier" && cartItems > 0 && (
                        <span
                          className={cn(
                            "absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[9px] font-bold leading-none",
                            active
                              ? "bg-background text-foreground ring-1 ring-foreground/20"
                              : "bg-primary text-primary-foreground",
                          )}
                          aria-label={`${cartItems} article${cartItems > 1 ? "s" : ""} dans le panier`}
                        >
                          {cartItems > 99 ? "99+" : cartItems}
                        </span>
                      )}
                    </span>
                    <span className={cn(active && "font-semibold")}>{item.label}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        <PushNotificationPrompt />
      </div>
    </AuthContext.Provider>
  );
}
