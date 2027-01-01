"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { Eye, EyeOff, Loader2, LockKeyhole, LogIn, UserRound } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { checkAuth, writeCachedAuthUser } from "@/lib/auth-cache";
import type { AuthUser } from "@/lib/types";
import { firstIssueMessage, loginSchema } from "@/lib/validation";

type FieldErrors = Partial<Record<"identifier" | "password", string>>;

export function LoginForm() {
  const router = useRouter();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // If a valid session already exists, go straight to the feed.
  useEffect(() => {
    let cancelled = false;
    void checkAuth().then((result) => {
      if (!cancelled && result.status === "authenticated") router.replace("/");
    });
    return () => {
      cancelled = true;
    };
  }, [router]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const parsed = loginSchema.safeParse({ identifier, password });
    if (!parsed.success) {
      const nextErrors: FieldErrors = {};
      for (const issue of parsed.error.issues) {
        const field = issue.path[0];
        if (field === "identifier" || field === "password") {
          nextErrors[field] = issue.message;
        }
      }
      setErrors(nextErrors);
      setFormError(firstIssueMessage(parsed.error));
      return;
    }

    setErrors({});
    setSubmitting(true);
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });
      const data = (await response.json().catch(() => null)) as
        | { user?: AuthUser; error?: string }
        | null;

      if (!response.ok) {
        setFormError(data?.error ?? "Connexion impossible. Réessayez.");
        return;
      }
      if (data?.user) writeCachedAuthUser(data.user);

      router.replace("/");
      router.refresh();
    } catch {
      setFormError("Connexion impossible. Vérifiez votre réseau et réessayez.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-7">
      <div className="space-y-2">
        <p className="font-mono text-[11px] uppercase tracking-[0.24em] text-muted-foreground">
          Bon retour
        </p>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
          Connexion à e-Kephale
        </h1>
        <p className="text-sm leading-6 text-muted-foreground">
          Connectez-vous avec votre <strong className="font-medium text-foreground">e-mail</strong>{" "}
          ou votre <strong className="font-medium text-foreground">numéro de téléphone</strong>,
          puis votre mot de passe.
        </p>
      </div>

      {formError && (
        <Alert variant="destructive">
          <AlertDescription>{formError}</AlertDescription>
        </Alert>
      )}

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div className="space-y-2">
          <Label htmlFor="identifier">E-mail ou numéro de téléphone</Label>
          <div className="relative">
            <UserRound className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="identifier"
              name="identifier"
              type="text"
              inputMode="email"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="vous@exemple.com ou +223 70 00 00 01"
              className="pl-9"
              value={identifier}
              onChange={(event) => setIdentifier(event.target.value)}
              aria-invalid={Boolean(errors.identifier)}
              aria-describedby={errors.identifier ? "identifier-error" : undefined}
              required
            />
          </div>
          {errors.identifier && (
            <p id="identifier-error" className="text-xs text-destructive">
              {errors.identifier}
            </p>
          )}
        </div>

        <div className="space-y-2">
          <Label htmlFor="password">Mot de passe</Label>
          <div className="relative">
            <LockKeyhole className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="password"
              name="password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              placeholder="Votre mot de passe"
              className="pl-9 pr-10"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              aria-invalid={Boolean(errors.password)}
              aria-describedby={errors.password ? "password-error" : undefined}
              required
            />
            <button
              type="button"
              onClick={() => setShowPassword((value) => !value)}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              aria-label={showPassword ? "Masquer le mot de passe" : "Afficher le mot de passe"}
            >
              {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </div>
          {errors.password && (
            <p id="password-error" className="text-xs text-destructive">
              {errors.password}
            </p>
          )}
        </div>

        <Button type="submit" className="h-11 w-full" disabled={submitting}>
          {submitting ? (
            <>
              <Loader2 className="animate-spin" />
              Connexion…
            </>
          ) : (
            <>
              <LogIn />
              Se connecter
            </>
          )}
        </Button>
      </form>

      <div className="rounded-xl border border-border/70 bg-muted/40 p-3.5 text-xs leading-5 text-muted-foreground">
        Un seul identifiant, deux possibilités : votre adresse e-mail ou votre
        numéro de téléphone enregistré à l&apos;inscription (indicatif du Mali :
        +223), accompagné de votre mot de passe.
      </div>

      <p className="text-center text-sm text-muted-foreground">
        Pas encore de compte ?{" "}
        <Link
          href="/inscription"
          className="font-medium text-foreground underline underline-offset-4 transition-colors hover:text-foreground/80"
        >
          Créer un compte
        </Link>
      </p>
    </div>
  );
}
