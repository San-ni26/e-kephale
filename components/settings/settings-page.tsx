"use client";

import {
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import {
  ArrowLeft,
  AtSign,
  Check,
  Download,
  KeyRound,
  Loader2,
  LogOut,
  Monitor,
  Moon,
  Phone,
  ShieldCheck,
  Smartphone,
  Sun,
  UserRound,
} from "lucide-react";
import { toast } from "sonner";

import { useAuth } from "@/components/app-shell";
import { PushNotificationToggle } from "@/components/notifications/push-notification-prompt";
import { ActivitySection } from "@/components/settings/activity-section";
import { UserAvatar } from "@/components/user-avatar";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { detachDevicePushSubscription } from "@/hooks/use-push-notifications";
import { writeCachedAuthUser } from "@/lib/auth-cache";
import { updateCache } from "@/lib/client-cache";
import { formatLongDate } from "@/lib/format";
import type { AuthUser, ProfileData } from "@/lib/types";
import {
  changePasswordSchema,
  firstIssueMessage,
  profileUpdateSchema,
} from "@/lib/validation";
import { cn } from "@/lib/utils";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

const THEME_OPTIONS = [
  { value: "light", label: "Clair", icon: Sun },
  { value: "dark", label: "Sombre", icon: Moon },
  { value: "system", label: "Système", icon: Monitor },
] as const;

function ProfileSection() {
  const { user, setUser } = useAuth();
  const [name, setName] = useState(user?.name ?? "");
  const [email, setEmail] = useState(user?.email ?? "");
  const [phone, setPhone] = useState(user?.phone ?? "");
  const [bio, setBio] = useState(user?.bio ?? "");
  const [errors, setErrors] = useState<Partial<Record<"name" | "email" | "phone" | "bio", string>>>({});
  const [saving, setSaving] = useState(false);

  const dirty = useMemo(() => {
    if (!user) return false;
    return (
      (user.name ?? "") !== name.trim() ||
      user.email !== email.trim().toLowerCase() ||
      user.phone !== phone.trim() ||
      (user.bio ?? "") !== bio.trim()
    );
  }, [user, name, email, phone, bio]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = profileUpdateSchema.safeParse({
      name,
      email,
      phone,
      bio: bio.trim() ? bio.trim() : null,
    });
    if (!parsed.success) {
      const nextErrors: Partial<Record<"name" | "email" | "phone" | "bio", string>> = {};
      for (const issue of parsed.error.issues) {
        const field = issue.path[0];
        if (
          (field === "name" ||
            field === "email" ||
            field === "phone" ||
            field === "bio") &&
          !nextErrors[field]
        ) {
          nextErrors[field] = issue.message;
        }
      }
      setErrors(nextErrors);
      toast.error(firstIssueMessage(parsed.error));
      return;
    }
    setErrors({});
    setSaving(true);
    try {
      const response = await fetch("/api/account", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });
      const data = (await response.json().catch(() => null)) as
        | { user?: AuthUser; error?: string }
        | null;
      if (!response.ok || !data?.user) {
        toast.error(data?.error ?? "Impossible d'enregistrer le profil.");
        return;
      }
      const updated = data.user;
      setName(updated.name ?? "");
      setEmail(updated.email);
      setPhone(updated.phone);
      setBio(updated.bio ?? "");
      setUser(updated);
      updateCache<ProfileData>(`profile:${updated.id}`, (current) => ({
        ...current,
        user: {
          ...current.user,
          name: updated.name,
          email: updated.email,
          phone: updated.phone,
          bio: updated.bio,
          profileImageUrl: updated.profileImageUrl,
        },
      }));
      toast.success("Profil mis à jour.");
    } catch {
      toast.error("Impossible d'enregistrer le profil.");
    } finally {
      setSaving(false);
    }
  }

  if (!user) return null;

  return (
    <Card className="border-border/70 shadow-none">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <UserRound className="size-4" />
          Profil
        </CardTitle>
        <CardDescription>
          Votre adresse e-mail et votre numéro de téléphone permettent tous deux
          de vous connecter, avec votre mot de passe.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="mb-5 flex items-center gap-3 rounded-xl border border-border/70 bg-muted/40 p-3">
          <UserAvatar
            name={user.name ?? user.email}
            src={user.profileImageUrl}
            className="size-11"
          />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">
              {user.name || "Sans nom"}
            </p>
            <p className="truncate text-xs text-muted-foreground">
              Membre depuis le {formatLongDate(user.createdAt)}
            </p>
          </div>
          <Button asChild size="sm" variant="outline">
            <Link href="/profil">Voir le profil</Link>
          </Button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div className="space-y-2">
            <Label htmlFor="profile-name">Nom complet</Label>
            <div className="relative">
              <UserRound className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="profile-name"
                autoComplete="name"
                value={name}
                onChange={(event) => {
                  setName(event.target.value);
                  setErrors((current) => ({ ...current, name: undefined }));
                }}
                className="pl-9"
                aria-invalid={Boolean(errors.name)}
                required
              />
            </div>
            {errors.name && <p className="text-xs text-destructive">{errors.name}</p>}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="profile-email">Adresse e-mail</Label>
              <div className="relative">
                <AtSign className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="profile-email"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={email}
                  onChange={(event) => {
                    setEmail(event.target.value);
                    setErrors((current) => ({ ...current, email: undefined }));
                  }}
                  className="pl-9"
                  aria-invalid={Boolean(errors.email)}
                  required
                />
              </div>
              {errors.email && (
                <p className="text-xs text-destructive">{errors.email}</p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="profile-phone">Numéro de téléphone</Label>
              <div className="relative">
                <Phone className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="profile-phone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  value={phone}
                  onChange={(event) => {
                    setPhone(event.target.value);
                    setErrors((current) => ({ ...current, phone: undefined }));
                  }}
                  className="pl-9"
                  aria-invalid={Boolean(errors.phone)}
                  required
                />
              </div>
              {errors.phone && (
                <p className="text-xs text-destructive">{errors.phone}</p>
              )}
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="profile-bio">Bio</Label>
            <Textarea
              id="profile-bio"
              placeholder="Présentez-vous en quelques mots…"
              maxLength={160}
              rows={3}
              value={bio}
              onChange={(event) => {
                setBio(event.target.value);
                setErrors((current) => ({ ...current, bio: undefined }));
              }}
              aria-invalid={Boolean(errors.bio)}
              className="resize-none"
            />
            <div className="flex items-center justify-between gap-2">
              {errors.bio ? (
                <p className="text-xs text-destructive">{errors.bio}</p>
              ) : (
                <span />
              )}
              <p className="font-mono text-[10px] text-muted-foreground">
                {bio.length}/160
              </p>
            </div>
          </div>

          <p className="text-xs leading-5 text-muted-foreground">
            Format international requis pour le téléphone avec l&apos;indicatif
            du pays (Mali : +223), par exemple{" "}
            <span className="font-mono">+223 70 00 00 01</span>. Vous pouvez
            vous connecter avec l&apos;un ou l&apos;autre identifiant.
          </p>

          <div className="flex justify-end">
            <Button type="submit" disabled={saving || !dirty}>
              {saving ? (
                <>
                  <Loader2 className="animate-spin" />
                  Enregistrement…
                </>
              ) : (
                <>
                  <Check />
                  Enregistrer les modifications
                </>
              )}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

function PasswordSection() {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [errors, setErrors] = useState<
    Partial<Record<"currentPassword" | "newPassword" | "confirmPassword", string>>
  >({});
  const [saving, setSaving] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = changePasswordSchema.safeParse({
      currentPassword,
      newPassword,
      confirmPassword,
    });
    if (!parsed.success) {
      const nextErrors: Partial<
        Record<"currentPassword" | "newPassword" | "confirmPassword", string>
      > = {};
      for (const issue of parsed.error.issues) {
        const field = issue.path[0];
        if (
          (field === "currentPassword" ||
            field === "newPassword" ||
            field === "confirmPassword") &&
          !nextErrors[field]
        ) {
          nextErrors[field] = issue.message;
        }
      }
      setErrors(nextErrors);
      toast.error(firstIssueMessage(parsed.error));
      return;
    }

    setErrors({});
    setSaving(true);
    try {
      const response = await fetch("/api/account/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });
      const data = (await response.json().catch(() => null)) as
        | { ok?: boolean; error?: string }
        | null;
      if (!response.ok) {
        toast.error(data?.error ?? "Impossible de modifier le mot de passe.");
        return;
      }
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      toast.success("Mot de passe mis à jour. Vos autres sessions sont déconnectées.");
    } catch {
      toast.error("Impossible de modifier le mot de passe.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card className="border-border/70 shadow-none">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <KeyRound className="size-4" />
          Mot de passe
        </CardTitle>
        <CardDescription>
          Choisissez un mot de passe d&apos;au moins 8 caractères comprenant une
          lettre et un chiffre.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div className="space-y-2">
            <Label htmlFor="current-password">Mot de passe actuel</Label>
            <Input
              id="current-password"
              type="password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(event) => {
                setCurrentPassword(event.target.value);
                setErrors((current) => ({ ...current, currentPassword: undefined }));
              }}
              aria-invalid={Boolean(errors.currentPassword)}
              required
            />
            {errors.currentPassword && (
              <p className="text-xs text-destructive">{errors.currentPassword}</p>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="new-password">Nouveau mot de passe</Label>
              <Input
                id="new-password"
                type="password"
                autoComplete="new-password"
                value={newPassword}
                onChange={(event) => {
                  setNewPassword(event.target.value);
                  setErrors((current) => ({ ...current, newPassword: undefined }));
                }}
                aria-invalid={Boolean(errors.newPassword)}
                required
              />
              {errors.newPassword && (
                <p className="text-xs text-destructive">{errors.newPassword}</p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="confirm-new-password">Confirmer</Label>
              <Input
                id="confirm-new-password"
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(event) => {
                  setConfirmPassword(event.target.value);
                  setErrors((current) => ({ ...current, confirmPassword: undefined }));
                }}
                aria-invalid={Boolean(errors.confirmPassword)}
                required
              />
              {errors.confirmPassword && (
                <p className="text-xs text-destructive">{errors.confirmPassword}</p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="flex items-start gap-1.5 text-xs leading-5 text-muted-foreground">
              <ShieldCheck className="mt-0.5 size-3.5 shrink-0" />
              La modification déconnecte les autres appareils.
            </p>
            <Button
              type="submit"
              variant="outline"
              disabled={
                saving ||
                !currentPassword ||
                !newPassword ||
                !confirmPassword
              }
            >
              {saving ? (
                <>
                  <Loader2 className="animate-spin" />
                  Mise à jour…
                </>
              ) : (
                "Mettre à jour le mot de passe"
              )}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

function AppearanceSection() {
  const { theme, setTheme } = useTheme();

  return (
    <Card className="border-border/70 shadow-none">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Sun className="size-4" />
          Apparence
        </CardTitle>
        <CardDescription>
          Choisissez le thème de l&apos;interface. Le thème Système suit les
          réglages de votre appareil.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div
          role="radiogroup"
          aria-label="Thème de l'application"
          className="grid grid-cols-3 gap-2"
        >
          {THEME_OPTIONS.map((option) => {
            const Icon = option.icon;
            const active = theme === option.value;
            return (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setTheme(option.value)}
                className={cn(
                  "flex flex-col items-center gap-2 rounded-xl border px-3 py-4 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  active
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border/70 bg-background hover:bg-muted",
                )}
              >
                <Icon className="size-4" />
                {option.label}
              </button>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}

function subscribeStandalone(onChange: () => void) {
  const media = window.matchMedia("(display-mode: standalone)");
  media.addEventListener("change", onChange);
  window.addEventListener("appinstalled", onChange);
  return () => {
    media.removeEventListener("change", onChange);
    window.removeEventListener("appinstalled", onChange);
  };
}

function getStandaloneSnapshot(): boolean {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function InstallSection() {
  const [promptEvent, setPromptEvent] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [installing, setInstalling] = useState(false);
  const installed = useSyncExternalStore(
    subscribeStandalone,
    getStandaloneSnapshot,
    () => false,
  );

  useEffect(() => {
    const handlePrompt = (event: Event) => {
      event.preventDefault();
      setPromptEvent(event as BeforeInstallPromptEvent);
    };
    const handleInstalled = () => {
      setPromptEvent(null);
    };

    window.addEventListener("beforeinstallprompt", handlePrompt);
    window.addEventListener("appinstalled", handleInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", handlePrompt);
      window.removeEventListener("appinstalled", handleInstalled);
    };
  }, []);

  async function handleInstall() {
    if (!promptEvent) return;
    setInstalling(true);
    try {
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      if (choice.outcome === "accepted") {
        toast.success("Installation lancée.");
      }
      setPromptEvent(null);
    } catch {
      toast.error("Installation indisponible pour le moment.");
    } finally {
      setInstalling(false);
    }
  }

  return (
    <Card className="border-border/70 shadow-none">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Smartphone className="size-4" />
          Application
        </CardTitle>
        <CardDescription>
          e-Kephale est une application web progressive : installez-la sur votre
          écran d&apos;accueil pour y accéder comme une application native.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap items-center justify-between gap-3">
        {installed ? (
          <p className="flex items-center gap-2 text-sm">
            <span className="flex size-6 items-center justify-center rounded-full bg-primary text-primary-foreground">
              <Check className="size-3.5" />
            </span>
            e-Kephale est installée sur cet appareil.
          </p>
        ) : promptEvent ? (
          <>
            <p className="text-sm text-muted-foreground">
              Installation disponible sur cet appareil.
            </p>
            <Button onClick={() => void handleInstall()} disabled={installing}>
              {installing ? (
                <Loader2 className="animate-spin" />
              ) : (
                <Download />
              )}
              Installer l&apos;application
            </Button>
          </>
        ) : (
          <p className="text-xs leading-5 text-muted-foreground">
            Sur mobile ou ordinateur, ouvrez le menu de votre navigateur puis
            choisissez <span className="font-medium text-foreground">« Installer l&apos;application »</span>{" "}
            ou <span className="font-medium text-foreground">« Ajouter à l&apos;écran d&apos;accueil »</span>.
          </p>
        )}
      </CardContent>
    </Card>
  );
}

export function SettingsPage() {
  const router = useRouter();
  const { user } = useAuth();
  const [loggingOut, setLoggingOut] = useState(false);

  async function handleLogout() {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      // Ne plus recevoir les notifications de ce compte sur cet appareil.
      await detachDevicePushSubscription();
      await fetch("/api/auth/logout", { method: "POST" });
    } catch {
      // The cookie is cleared server-side; continue to the login screen anyway.
    }
    writeCachedAuthUser(null);
    router.replace("/connexion");
    router.refresh();
  }

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto w-full max-w-3xl space-y-5 px-4 py-6 sm:px-6 lg:py-8">
        <div>
          <Button asChild size="sm" variant="ghost" className="-ml-2 mb-2">
            <Link href="/profil">
              <ArrowLeft />
              Retour au profil
            </Link>
          </Button>
          <p className="font-mono text-[10px] uppercase tracking-[0.24em] text-muted-foreground">
            Compte
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">
            Paramètres
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Gérez votre profil, votre activité commerciale ou livreur, votre
            sécurité et l&apos;apparence de l&apos;application.
          </p>
        </div>

        <ProfileSection />
        <ActivitySection />
        <PasswordSection />
        <AppearanceSection />
        <PushNotificationToggle />
        <InstallSection />

        <Card className="border-border/70 shadow-none">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 py-4">
            <div className="min-w-0">
              <p className="text-sm font-medium">Session</p>
              <p className="mt-0.5 truncate text-xs text-muted-foreground">
                Connecté en tant que {user?.email ?? ""}
                {user?.phone ? ` · ${user.phone}` : ""}
              </p>
            </div>
            <Button
              variant="outline"
              onClick={() => void handleLogout()}
              disabled={loggingOut}
            >
              {loggingOut ? (
                <Loader2 className="animate-spin" />
              ) : (
                <LogOut />
              )}
              Se déconnecter
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
