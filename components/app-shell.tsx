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

  // Accueil et carte occupent tout l'écran sous la barre d'état du téléphone :
  // sur mobile/tablette, la navigation flotte par-dessus le contenu au lieu de
  // réduire sa hauteur. La marge haute `safe-area-inset-top` garantit que le
  // contenu commence bien sous les informations système (heure, batterie, réseau).
  const immersive = pathname === "/" || pathname === "/carte";

  return (
    <AuthContext.Provider value={value}>
      <div className="relative flex h-dvh flex-col overflow-hidden bg-background pt-[env(safe-area-inset-top)]">
        <main className="relative min-h-0 flex-1 overflow-hidden">{children}</main>

        <nav
          aria-label="Navigation principale"
          className={cn(
            "z-50 shrink-0 border-t border-border/60 bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur supports-[backdrop-filter]:bg-background/85 md:border-t-0 md:bg-transparent md:pb-4 md:pt-1",
            immersive && "ek-immersive-nav",
          )}
        >
          <ul className="mx-auto flex h-16 max-w-2xl items-stretch justify-around px-2 md:h-auto md:w-fit md:items-center md:gap-1 md:rounded-full md:border md:border-border/70 md:bg-background/95 md:p-1.5 md:shadow-lg md:shadow-black/5">
            {NAV_ITEMS.map((item) => {
              const active = isActive(pathname, item.href);
              const Icon = item.icon;
              return (
                <li key={item.href} className="flex-1 md:flex-none">
                  <Link
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "group flex h-full flex-col items-center justify-center gap-0.5 rounded-xl px-2 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:h-auto md:flex-row md:gap-2 md:rounded-full md:px-4 md:py-1.5 md:text-sm",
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
      </div>
    </AuthContext.Provider>
  );
}
