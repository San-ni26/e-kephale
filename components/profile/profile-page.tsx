"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
} from "react";
import Link from "next/link";
import {
  ArrowRight,
  Camera,
  Film,
  Heart,
  Loader2,
  MapPin,
  MessageCircle,
  Play,
  Plus,
  RefreshCw,
  Settings,
  ShoppingBag,
  Store,
  Trash2,
  UserPlus,
} from "lucide-react";
import { toast } from "sonner";

import { useAuth } from "@/components/app-shell";
import { PublishDialog } from "@/components/feed/publish-dialog";
import { UserAvatar } from "@/components/user-avatar";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useRealtime } from "@/hooks/use-realtime";
import {
  isCacheFresh,
  readCache,
  revalidateCache,
  writeCache,
} from "@/lib/client-cache";
import {
  hasRealtimeEventSince,
  isRealtimeConnected,
} from "@/lib/realtime-client";
import { formatFcfa } from "@/lib/geo";
import { formatCount, formatLongDate, timeAgo } from "@/lib/format";
import { IMAGE_TYPES } from "@/lib/image-upload";
import type {
  AuthUser,
  FeedReel,
  ProfileData,
  ProfileSummaryUser,
} from "@/lib/types";
import { MAX_AVATAR_IMAGE_BYTES } from "@/lib/user-images";
import { cn } from "@/lib/utils";

const PROFILE_STALE_MS = 60_000;

function profileHandle(name: string | null, email: string): string {
  const source = (name ?? email.split("@")[0] ?? "utilisateur")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
  return source || "utilisateur";
}

function ReelTile({
  reel,
  onOpen,
  showAuthor = false,
}: {
  reel: FeedReel;
  onOpen: (reel: FeedReel) => void;
  showAuthor?: boolean;
}) {
  const holderRef = useRef<HTMLButtonElement>(null);
  const [visible, setVisible] = useState(
    () => typeof IntersectionObserver === "undefined",
  );

  // Ne télécharge la métadonnée vidéo que lorsque la tuile approche du viewport.
  useEffect(() => {
    if (visible) return;
    const node = holderRef.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: "200px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [visible]);

  return (
    <button
      ref={holderRef}
      type="button"
      onClick={() => onOpen(reel)}
      className="group relative aspect-[9/16] overflow-hidden rounded-xl border border-border/60 bg-black text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      aria-label={reel.caption ?? `Vidéo de ${reel.author.name}`}
    >
      {visible ? (
        <video
          src={reel.videoUrl}
          muted
          playsInline
          preload="metadata"
          className="h-full w-full object-cover"
          onLoadedMetadata={(event) => {
            try {
              event.currentTarget.currentTime = 0.1;
            } catch {
              // Seeking may fail before the video is ready; the tile still renders.
            }
          }}
        />
      ) : (
        <span className="flex h-full w-full items-center justify-center bg-gradient-to-br from-neutral-800 via-neutral-900 to-black text-white/30">
          <Film className="size-6" />
        </span>
      )}
      <span className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/20" />

      {reel.product && (
        <span className="absolute inset-x-1.5 top-1.5 truncate rounded-md bg-black/60 px-1.5 py-0.5 text-[10px] font-medium text-white backdrop-blur">
          {reel.product.name}
        </span>
      )}

      <span className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-1.5 p-2 text-white">
        <span className="flex items-center gap-1 text-[11px] font-semibold">
          <Heart className={cn("size-3.5", reel.liked && "fill-current")} />
          {formatCount(reel.likeCount)}
        </span>
        {reel.product ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-white px-1.5 py-0.5 text-[9px] font-semibold text-black">
            <ShoppingBag className="size-2.5" />
            Boutique
          </span>
        ) : showAuthor ? (
          <span className="max-w-[70%] truncate text-[10px] text-white/85">
            {reel.author.name}
          </span>
        ) : (
          <span className="flex items-center gap-1 text-[11px]">
            <MessageCircle className="size-3.5" />
            {formatCount(reel.commentCount)}
          </span>
        )}
      </span>

      <span className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-0 transition-opacity group-hover:opacity-100">
        <span className="flex size-10 items-center justify-center rounded-full border border-white/20 bg-black/45 text-white backdrop-blur">
          <Play className="ml-0.5 size-4 fill-white" />
        </span>
      </span>
    </button>
  );
}

function FollowListDialog({
  open,
  onOpenChange,
  title,
  emptyLabel,
  users,
  currentUserId,
  busyId,
  onToggleFollow,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  emptyLabel: string;
  users: ProfileSummaryUser[];
  currentUserId: string;
  busyId: string | null;
  onToggleFollow: (userId: string) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[80dvh] overflow-y-auto sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className="sr-only">
            Liste des comptes liés à votre profil.
          </DialogDescription>
        </DialogHeader>
        {users.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            {emptyLabel}
          </p>
        ) : (
          <ul className="space-y-2">
            {users.map((person) => (
              <li
                key={person.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-border/70 p-2.5"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <UserAvatar
                    name={person.name}
                    src={person.profileImageUrl}
                    className="size-9 text-[11px]"
                  />
                  <span className="truncate text-sm font-medium">
                    {person.name}
                  </span>
                </div>
                {person.id !== currentUserId && (
                  <Button
                    size="sm"
                    variant={person.isFollowing ? "outline" : "default"}
                    disabled={busyId === person.id}
                    onClick={() => onToggleFollow(person.id)}
                  >
                    {busyId === person.id && (
                      <Loader2 className="animate-spin" />
                    )}
                    {person.isFollowing ? "Abonné" : "Suivre"}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function ProfilePage() {
  const { user, setUser } = useAuth();
  const cacheKey = `profile:${user?.id ?? "me"}`;
  const cachedProfile = readCache<ProfileData>(cacheKey);
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const [profile, setProfile] = useState<ProfileData | null>(
    () => cachedProfile?.data ?? null,
  );
  const [loading, setLoading] = useState(() => !cachedProfile);
  const [error, setError] = useState<string | null>(null);
  const [publishOpen, setPublishOpen] = useState(false);
  const [viewerReel, setViewerReel] = useState<FeedReel | null>(null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [removingAvatar, setRemovingAvatar] = useState(false);
  const [followList, setFollowList] = useState<
    "followers" | "following" | null
  >(null);
  const [followBusyId, setFollowBusyId] = useState<string | null>(null);

  const applyProfile = useCallback(
    (data: ProfileData) => {
      setProfile(data);
      setError(null);
      setUser((current: AuthUser | null) => {
        if (!current) return current;
        if (
          current.name === data.user.name &&
          current.bio === data.user.bio &&
          current.profileImageUrl === data.user.profileImageUrl
        ) {
          return current;
        }
        return {
          ...current,
          name: data.user.name,
          bio: data.user.bio,
          profileImageUrl: data.user.profileImageUrl,
        };
      });
    },
    [setUser],
  );

  const loadProfile = useCallback(
    async (showSpinner = true, force = false) => {
      const cached = readCache<ProfileData>(cacheKey);
      if (!force && cached && isCacheFresh(cached, PROFILE_STALE_MS)) {
        applyProfile(cached.data);
        if (showSpinner) setLoading(false);
        return;
      }
      if (showSpinner) setLoading(true);
      const result = await revalidateCache<ProfileData>(cacheKey, "/api/profile");
      if (result.ok) {
        applyProfile(result.data);
      } else if (result.cached) {
        applyProfile(result.cached);
      } else {
        setError(result.error ?? "Impossible de charger votre profil.");
      }
      if (showSpinner) setLoading(false);
    },
    [cacheKey, applyProfile],
  );

  // Temps réel : le profil est revalidé silencieusement quand un abonnement
  // ou une information de profil change (ou après reconnexion).
  useRealtime(() => {
    void loadProfile(false, true);
  }, ["profile"]);

  // Cache mémoire + ETag : le profil réapparaît instantanément au retour dans
  // la page et n'est revalidé qu'après 60 s (réponse 304 sans corps si inchangé).
  useEffect(() => {
    const entry = readCache<ProfileData>(cacheKey);
    if (entry) {
      const connected = isRealtimeConnected();
      const changedSinceCache = hasRealtimeEventSince(
        ["profile"],
        entry.updatedAt,
      );
      if (!(connected && changedSinceCache)) {
        if (isCacheFresh(entry, PROFILE_STALE_MS)) {
          return;
        }
        if (connected) {
          return;
        }
      }
    }

    let cancelled = false;
    void revalidateCache<ProfileData>(cacheKey, "/api/profile").then((result) => {
      if (cancelled) return;
      if (result.ok) {
        applyProfile(result.data);
        setError(null);
      } else if (result.cached) {
        applyProfile(result.cached);
      } else if (result.status !== 401) {
        setError(
          result.error ??
            "Impossible de charger le profil. Vérifiez votre connexion.",
        );
      }
      setLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [cacheKey, applyProfile]);

  function applyUpdatedUser(updated: AuthUser) {
    setUser(updated);
    if (!profile) return;
    const next: ProfileData = {
      ...profile,
      user: {
        ...profile.user,
        name: updated.name,
        bio: updated.bio,
        profileImageUrl: updated.profileImageUrl,
      },
    };
    writeCache<ProfileData>(cacheKey, next, null);
    setProfile(next);
  }

  async function handleAvatarSelected(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    if (file.type && !IMAGE_TYPES[file.type]) {
      toast.error("Formats acceptés : JPEG, PNG ou WebP.");
      return;
    }
    if (file.size > MAX_AVATAR_IMAGE_BYTES) {
      toast.error("L'image dépasse la taille maximale autorisée (5 Mo).");
      return;
    }

    setUploadingAvatar(true);
    try {
      const body = new FormData();
      body.append("image", file);
      const response = await fetch("/api/account/avatar", {
        method: "POST",
        body,
      });
      const data = (await response.json().catch(() => null)) as
        | { user?: AuthUser; error?: string }
        | null;
      if (!response.ok || !data?.user) {
        toast.error(data?.error ?? "Impossible d'envoyer la photo de profil.");
        return;
      }
      applyUpdatedUser(data.user);
      toast.success("Photo de profil mise à jour.");
    } catch {
      toast.error("Impossible d'envoyer la photo de profil.");
    } finally {
      setUploadingAvatar(false);
    }
  }

  async function handleRemoveAvatar() {
    setRemovingAvatar(true);
    try {
      const response = await fetch("/api/account/avatar", {
        method: "DELETE",
      });
      const data = (await response.json().catch(() => null)) as
        | { user?: AuthUser; error?: string }
        | null;
      if (!response.ok || !data?.user) {
        toast.error(data?.error ?? "Impossible de retirer la photo de profil.");
        return;
      }
      applyUpdatedUser(data.user);
      toast.success("Photo de profil retirée.");
    } catch {
      toast.error("Impossible de retirer la photo de profil.");
    } finally {
      setRemovingAvatar(false);
    }
  }

  async function handleToggleFollow(targetId: string) {
    setFollowBusyId(targetId);
    try {
      const response = await fetch(`/api/users/${targetId}/follow`, {
        method: "POST",
      });
      const data = (await response.json().catch(() => null)) as
        | { following?: boolean; error?: string }
        | null;
      if (!response.ok || typeof data?.following !== "boolean") {
        toast.error(data?.error ?? "Impossible de modifier l'abonnement.");
        return;
      }
      await loadProfile(false, true);
    } catch {
      toast.error("Impossible de modifier l'abonnement.");
    } finally {
      setFollowBusyId(null);
    }
  }

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" />
        Chargement du profil…
      </div>
    );
  }

  if (error || !profile) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
        <p className="text-sm">{error ?? "Profil indisponible."}</p>
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            setError(null);
            void loadProfile(true, true);
          }}
        >
          <RefreshCw />
          Réessayer
        </Button>
      </div>
    );
  }

  const displayName = profile.user.name ?? user?.name ?? "Utilisateur";
  const handle = profileHandle(profile.user.name, profile.user.email);
  const followUsers = followList ? profile[followList] : [];

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto w-full max-w-3xl pb-10">
        {/* Bannière */}
        <div className="relative h-32 bg-gradient-to-br from-primary via-primary/70 to-muted sm:h-40">
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,transparent,rgba(0,0,0,0.35))]" />
          <div className="absolute inset-x-0 top-0 flex items-center justify-end p-3 sm:p-4">
            <Button
              asChild
              size="sm"
              variant="secondary"
              className="bg-black/30 text-white backdrop-blur hover:bg-black/50"
            >
              <Link href="/parametres">
                <Settings />
                Paramètres
              </Link>
            </Button>
          </div>
        </div>

        <div className="px-4 sm:px-6">
          {/* Avatar + actions */}
          <div className="-mt-12 flex items-end justify-between gap-3 sm:-mt-14">
            <div className="relative">
              <UserAvatar
                name={displayName}
                src={profile.user.profileImageUrl}
                className="size-24 border-4 border-background text-2xl shadow-lg sm:size-28"
              />
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                onChange={(event) => void handleAvatarSelected(event)}
                disabled={uploadingAvatar || removingAvatar}
              />
              <button
                type="button"
                onClick={() => avatarInputRef.current?.click()}
                disabled={uploadingAvatar || removingAvatar}
                aria-label="Changer la photo de profil"
                className="absolute bottom-0.5 right-0.5 flex size-8 items-center justify-center rounded-full border-2 border-background bg-primary text-primary-foreground shadow-md transition hover:bg-primary/90 disabled:opacity-60"
              >
                {uploadingAvatar ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <Camera className="size-3.5" />
                )}
              </button>
              {profile.user.profileImageUrl && (
                <button
                  type="button"
                  onClick={() => void handleRemoveAvatar()}
                  disabled={uploadingAvatar || removingAvatar}
                  aria-label="Retirer la photo de profil"
                  className="absolute -left-1 top-1 flex size-7 items-center justify-center rounded-full border border-background bg-background/90 text-destructive shadow transition hover:bg-background disabled:opacity-60"
                >
                  {removingAvatar ? (
                    <Loader2 className="size-3 animate-spin" />
                  ) : (
                    <Trash2 className="size-3.5" />
                  )}
                </button>
              )}
            </div>

            <div className="mb-1 flex shrink-0 gap-2">
              <Button asChild size="sm" variant="outline">
                <Link href="/parametres">Modifier</Link>
              </Button>
              <Button size="sm" onClick={() => setPublishOpen(true)}>
                <Plus />
                Publier
              </Button>
            </div>
          </div>

          {/* Identité */}
          <div className="mt-3">
            <h2 className="text-xl font-semibold tracking-tight">
              {displayName}
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              @{handle} · Membre depuis le{" "}
              {formatLongDate(profile.user.createdAt)}
            </p>
            {profile.user.bio ? (
              <p className="mt-2 whitespace-pre-line text-sm leading-6">
                {profile.user.bio}
              </p>
            ) : (
              <p className="mt-2 text-sm text-muted-foreground">
                Aucune bio pour l&apos;instant.{" "}
                <Link
                  href="/parametres"
                  className="font-medium text-foreground underline-offset-4 hover:underline"
                >
                  Ajouter une bio
                </Link>
              </p>
            )}
          </div>

          {/* Statistiques */}
          <div className="mt-4 grid grid-cols-3 divide-x divide-border/70 overflow-hidden rounded-2xl border border-border/70 bg-card">
            <button
              type="button"
              onClick={() => setFollowList("followers")}
              className="flex flex-col items-center gap-0.5 px-2 py-3 transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            >
              <span className="text-lg font-semibold">
                {formatCount(profile.stats.followers)}
              </span>
              <span className="text-[11px] text-muted-foreground">Abonnés</span>
            </button>
            <button
              type="button"
              onClick={() => setFollowList("following")}
              className="flex flex-col items-center gap-0.5 px-2 py-3 transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            >
              <span className="text-lg font-semibold">
                {formatCount(profile.stats.following)}
              </span>
              <span className="text-[11px] text-muted-foreground">
                Abonnements
              </span>
            </button>
            <div className="flex flex-col items-center gap-0.5 px-2 py-3">
              <span className="text-lg font-semibold">
                {formatCount(profile.stats.likes)}
              </span>
              <span className="text-[11px] text-muted-foreground">J&apos;aime</span>
            </div>
          </div>

          {/* Onglets */}
          <Tabs defaultValue="videos" className="mt-5">
            <TabsList
              variant="line"
              className="w-full justify-start gap-2 border-b border-border/70 p-0"
            >
              <TabsTrigger value="videos" className="flex-none px-3">
                <Film />
                Vidéos
                <span className="font-mono text-[10px] text-muted-foreground">
                  {profile.reels.length}
                </span>
              </TabsTrigger>
              <TabsTrigger value="shop" className="flex-none px-3">
                <Store />
                Boutique
                {profile.shopReels.length > 0 && (
                  <span className="font-mono text-[10px] text-muted-foreground">
                    {profile.shopReels.length}
                  </span>
                )}
              </TabsTrigger>
              <TabsTrigger value="liked" className="flex-none px-3">
                <Heart />
                J&apos;aime
              </TabsTrigger>
            </TabsList>

            <TabsContent value="videos" className="mt-4">
              {profile.reels.length === 0 ? (
                <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-border/70 px-4 py-10 text-center">
                  <span className="flex size-11 items-center justify-center rounded-full border border-border bg-muted/40">
                    <Film className="size-5" />
                  </span>
                  <div>
                    <p className="text-sm font-medium">
                      Aucune vidéo publiée
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Partagez votre première vidéo pour l&apos;afficher ici.
                    </p>
                  </div>
                  <Button size="sm" onClick={() => setPublishOpen(true)}>
                    <Plus />
                    Publier un reel
                  </Button>
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
                  {profile.reels.map((reel) => (
                    <ReelTile
                      key={reel.id}
                      reel={reel}
                      onOpen={setViewerReel}
                    />
                  ))}
                </div>
              )}
            </TabsContent>

            <TabsContent value="shop" className="mt-4 space-y-4">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold">Compte boutique</h2>
                    <p className="text-xs text-muted-foreground">
                      Vos commerces et les vidéos où un produit est associé.
                    </p>
                  </div>
                  <Button asChild size="sm" variant="ghost">
                    <Link href="/commerce">
                      Espace commercial
                      <ArrowRight />
                    </Link>
                  </Button>
                </div>

                {profile.businesses.length > 0 ? (
                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    {profile.businesses.map((business) => (
                      <Link
                        key={business.id}
                        href={`/commerce/${business.id}`}
                        className="flex items-center justify-between gap-3 rounded-xl border border-border/70 p-3 transition-colors hover:bg-muted/50"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted">
                            {business.profileImageUrl ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={business.profileImageUrl}
                                alt={`Photo de profil de ${business.name}`}
                                loading="lazy"
                                decoding="async"
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <Store className="size-4 text-muted-foreground" />
                            )}
                          </span>
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-medium">
                              {business.name}
                            </span>
                            <span className="block truncate text-[11px] text-muted-foreground">
                              {business.category} · {business.productCount}{" "}
                              produit(s)
                            </span>
                          </span>
                        </div>
                        <ArrowRight className="size-4 shrink-0 text-muted-foreground" />
                      </Link>
                    ))}
                  </div>
                ) : (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-border/70 p-3">
                    <p className="text-xs text-muted-foreground">
                      Vous n&apos;avez pas encore de compte boutique.
                    </p>
                    <Button asChild size="sm" variant="outline">
                      <Link href="/parametres">
                        <Store />
                        Créer ma boutique
                      </Link>
                    </Button>
                  </div>
                )}
              </div>

              {profile.shopReels.length === 0 ? (
                <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-border/70 px-4 py-8 text-center">
                  <span className="flex size-11 items-center justify-center rounded-full border border-border bg-muted/40">
                    <ShoppingBag className="size-5" />
                  </span>
                  <div>
                    <p className="text-sm font-medium">
                      Aucune vidéo boutique
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Publiez une vidéo en associant un produit de votre
                      boutique pour afficher « Passer la commande ».
                    </p>
                  </div>
                  {profile.businesses.length > 0 && (
                    <Button size="sm" onClick={() => setPublishOpen(true)}>
                      <Plus />
                      Publier une vidéo boutique
                    </Button>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
                  {profile.shopReels.map((reel) => (
                    <ReelTile
                      key={reel.id}
                      reel={reel}
                      onOpen={setViewerReel}
                    />
                  ))}
                </div>
              )}
            </TabsContent>

            <TabsContent value="liked" className="mt-4">
              {profile.likedReels.length === 0 ? (
                <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-border/70 px-4 py-10 text-center">
                  <span className="flex size-11 items-center justify-center rounded-full border border-border bg-muted/40">
                    <Heart className="size-5" />
                  </span>
                  <div>
                    <p className="text-sm font-medium">Aucune vidéo aimée</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Les vidéos que vous aimez dans le fil apparaîtront ici.
                    </p>
                  </div>
                  <Button asChild size="sm" variant="outline">
                    <Link href="/">Parcourir le fil</Link>
                  </Button>
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
                  {profile.likedReels.map((reel) => (
                    <ReelTile
                      key={reel.id}
                      reel={reel}
                      onOpen={setViewerReel}
                      showAuthor
                    />
                  ))}
                </div>
              )}
            </TabsContent>
          </Tabs>
        </div>
      </div>

      <PublishDialog
        open={publishOpen}
        onOpenChange={setPublishOpen}
        onPublished={() => {
          void loadProfile(false, true);
        }}
      />

      <FollowListDialog
        open={followList !== null}
        onOpenChange={(open) => {
          if (!open) setFollowList(null);
        }}
        title={followList === "followers" ? "Abonnés" : "Abonnements"}
        emptyLabel={
          followList === "followers"
            ? "Aucun abonné pour le moment."
            : "Vous ne suivez encore personne."
        }
        users={followUsers}
        currentUserId={profile.user.id}
        busyId={followBusyId}
        onToggleFollow={(targetId) => void handleToggleFollow(targetId)}
      />

      <Dialog
        open={viewerReel !== null}
        onOpenChange={(open) => {
          if (!open) setViewerReel(null);
        }}
      >
        <DialogContent className="max-h-[94dvh] overflow-y-auto p-0 sm:max-w-sm">
          <DialogHeader className="sr-only">
            <DialogTitle>Vidéo</DialogTitle>
            <DialogDescription>
              Lecture de la vidéo sélectionnée.
            </DialogDescription>
          </DialogHeader>
          {viewerReel && (
            <div>
              <video
                key={viewerReel.id}
                src={viewerReel.videoUrl}
                controls
                autoPlay
                loop
                playsInline
                preload="metadata"
                className="max-h-[62dvh] w-full bg-black object-contain"
              />
              <div className="space-y-3 p-4">
                <div className="flex items-center gap-2.5">
                  <UserAvatar
                    name={viewerReel.author.name}
                    src={viewerReel.author.profileImageUrl}
                    className="size-9 text-[11px]"
                  />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">
                      {viewerReel.author.name}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      {timeAgo(viewerReel.createdAt)}
                    </p>
                  </div>
                </div>

                {viewerReel.caption && (
                  <p className="text-sm leading-6">{viewerReel.caption}</p>
                )}

                {viewerReel.location && (
                  <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <MapPin className="size-3.5" />
                    {viewerReel.location}
                  </p>
                )}

                {viewerReel.product && (
                  <Button asChild className="w-full justify-between" size="sm">
                    <Link href={`/produits/${viewerReel.product.id}`}>
                      <span className="flex min-w-0 items-center gap-2">
                        <ShoppingBag className="size-4 shrink-0" />
                        <span className="truncate">
                          Commander · {viewerReel.product.name}
                        </span>
                      </span>
                      <span className="shrink-0 font-mono text-[11px] opacity-80">
                        {formatFcfa(viewerReel.product.price)}
                      </span>
                    </Link>
                  </Button>
                )}

                <div className="flex items-center gap-4 border-t border-border/60 pt-3 text-xs text-muted-foreground">
                  <span className="flex items-center gap-1.5">
                    <Heart
                      className={cn(
                        "size-4",
                        viewerReel.liked && "fill-current text-foreground",
                      )}
                    />
                    {formatCount(viewerReel.likeCount)}
                  </span>
                  <span className="flex items-center gap-1.5">
                    <MessageCircle className="size-4" />
                    {formatCount(viewerReel.commentCount)}
                  </span>
                  {!viewerReel.isOwner && (
                    <span className="ml-auto flex items-center gap-1.5">
                      <UserPlus className="size-3.5" />
                      {viewerReel.author.name}
                    </span>
                  )}
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
