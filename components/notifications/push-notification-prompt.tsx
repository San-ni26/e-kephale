"use client";

import { Bell, BellOff, X } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { usePushNotifications } from "@/hooks/use-push-notifications";

const PROMPT_DISMISSED_KEY = "push-prompt-dismissed";

function wasPromptDismissed(): boolean {
  try {
    return window.localStorage.getItem(PROMPT_DISMISSED_KEY) === "true";
  } catch {
    return false;
  }
}

function rememberPromptDismissed() {
  try {
    window.localStorage.setItem(PROMPT_DISMISSED_KEY, "true");
  } catch {
    // Stockage indisponible (navigation privée).
  }
}

/**
 * Composant qui demande à l'utilisateur d'activer les notifications push.
 * S'affiche une seule fois et peut être fermé.
 */
export function PushNotificationPrompt() {
  const [isDismissed, setIsDismissed] = useState(false);
  const [showPrompt, setShowPrompt] = useState(false);
  const push = usePushNotifications();

  useEffect(() => {
    // Si déjà abonné, ne rien afficher et marquer comme dismissed
    if (push.isSubscribed) {
      setShowPrompt(false);
      setIsDismissed(true);
      rememberPromptDismissed();
      return;
    }

    // Ne jamais proposer si le navigateur a bloqué les notifications.
    if (!push.isSupported || push.permission === "denied") {
      setShowPrompt(false);
      return;
    }

    // Vérifier si l'utilisateur a déjà été invité
    if (wasPromptDismissed()) {
      setIsDismissed(true);
      return;
    }

    // Attendre quelques secondes avant d'afficher le prompt
    const timer = setTimeout(() => {
      if (push.isSupported && !push.isSubscribed && !push.isLoading) {
        setShowPrompt(true);
      }
    }, 5000); // 5 secondes après le chargement

    return () => clearTimeout(timer);
  }, [push.isSupported, push.isSubscribed, push.permission, push.isLoading]);

  const handleEnable = async () => {
    const success = await push.subscribe();
    if (success) {
      setShowPrompt(false);
      setIsDismissed(true);
      rememberPromptDismissed();
      return;
    }

    // Échec : on garde le prompt visible pour permettre une nouvelle tentative.
    // On ne mémorise le refus que si le navigateur a réellement bloqué.
    toast.error(
      Notification.permission === "denied"
        ? "Notifications bloquées. Autorisez-les dans les réglages du site."
        : "Impossible d'activer les notifications. Réessayez plus tard.",
    );
    if (Notification.permission === "denied") {
      setShowPrompt(false);
    }
  };

  const handleDismiss = () => {
    setShowPrompt(false);
    setIsDismissed(true);
    rememberPromptDismissed();
  };

  if (!showPrompt || isDismissed) {
    return null;
  }

  return (
    <div className="fixed bottom-[calc(5rem+env(safe-area-inset-bottom,0px))] left-4 right-4 z-50 mx-auto max-w-md animate-in slide-in-from-bottom-5 lg:bottom-6 lg:left-auto lg:right-8">
      <div className="rounded-xl border bg-card p-4 shadow-lg">
        <div className="flex items-start gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/10">
            <Bell className="size-5 text-primary" />
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="font-semibold">Activer les notifications</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Recevez des alertes pour vos messages, commandes et livraisons même
              quand l&apos;application est fermée.
            </p>
            {push.error && (
              <p className="mt-2 text-xs text-destructive">{push.error}</p>
            )}
            <div className="mt-3 flex gap-2">
              <Button
                size="sm"
                onClick={() => void handleEnable()}
                disabled={push.isLoading}
                className="focus-visible:outline-none focus-visible:ring-0"
              >
                <Bell className="mr-2 size-4" />
                Activer
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={handleDismiss}
                className="focus-visible:outline-none focus-visible:ring-0"
              >
                Plus tard
              </Button>
            </div>
          </div>
          <button
            onClick={handleDismiss}
            className="shrink-0 rounded-lg p-1 hover:bg-muted focus:outline-none"
            aria-label="Fermer"
          >
            <X className="size-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Section de paramètres pour activer/désactiver les notifications push.
 * À utiliser dans la page des paramètres.
 */
export function PushNotificationToggle() {
  const push = usePushNotifications();
  const [sendingTest, setSendingTest] = useState(false);

  const handleToggle = async () => {
    if (push.isSubscribed) {
      const success = await push.unsubscribe();
      if (!success) {
        toast.error("Impossible de désactiver les notifications.");
      }
      return;
    }

    const success = await push.subscribe();
    if (success) {
      toast.success("Notifications activées sur cet appareil.");
    } else {
      toast.error(
        Notification.permission === "denied"
          ? "Notifications bloquées. Autorisez-les dans les réglages du site."
          : "Impossible d'activer les notifications.",
      );
    }
  };

  const handleTest = async () => {
    if (sendingTest) return;
    setSendingTest(true);
    try {
      const response = await fetch("/api/push/test", { method: "POST" });
      const data = (await response.json().catch(() => ({}))) as {
        sent?: number;
        failed?: number;
        error?: string;
      };
      if (!response.ok) {
        throw new Error(data.error || "Impossible d'envoyer la notification.");
      }
      if ((data.sent ?? 0) > 0) {
        toast.success(
          "Notification de test envoyée. Verrouillez l'écran pour vérifier qu'elle arrive.",
        );
      } else {
        toast.error(
          "Aucun appareil abonné. Activez les notifications puis réessayez.",
        );
      }
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Impossible d'envoyer la notification de test.",
      );
    } finally {
      setSendingTest(false);
    }
  };

  return (
    <Card className="border-border/70 shadow-none">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Bell className="size-4" />
          Notifications
        </CardTitle>
        <CardDescription>
          Recevez des alertes pour vos messages, commandes et livraisons, même
          lorsque l&apos;application est fermée.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {!push.isSupported ? (
          <div className="flex items-center gap-3 rounded-lg border border-dashed p-4">
            <BellOff className="size-5 text-muted-foreground" />
            <div className="flex-1">
              <p className="text-sm font-medium">
                {push.needsInstall
                  ? "Installez l'application sur l'écran d'accueil"
                  : "Notifications push non disponibles"}
              </p>
              <p className="text-xs text-muted-foreground">
                {push.needsInstall
                  ? "Sur iPhone et iPad, les notifications push ne fonctionnent que dans l'application installée : partagez cette page vers « Sur l'écran d'accueil », ouvrez e-Kephale depuis l'icône, puis activez les notifications ici."
                  : "Votre navigateur ne supporte pas les notifications push."}
              </p>
            </div>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-medium">
                  {push.isSubscribed
                    ? "Notifications activées sur cet appareil"
                    : "Notifications désactivées sur cet appareil"}
                </p>
                <p className="text-xs text-muted-foreground">
                  {push.permission === "denied"
                    ? "Les notifications sont bloquées dans les réglages de votre navigateur."
                    : push.isSubscribed
                      ? "Vous recevez les alertes de votre compte."
                      : "Activez pour recevoir les alertes de votre compte."}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {push.isSubscribed && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void handleTest()}
                    disabled={sendingTest}
                  >
                    {sendingTest ? "Envoi..." : "Envoyer un test"}
                  </Button>
                )}
                <Button
                  size="sm"
                  variant={push.isSubscribed ? "destructive" : "default"}
                  onClick={() => void handleToggle()}
                  disabled={push.isLoading}
                >
                  {push.isLoading
                    ? "..."
                    : push.isSubscribed
                      ? "Désactiver"
                      : "Activer"}
                </Button>
              </div>
            </div>
            {push.error && (
              <p className="mt-3 text-xs text-destructive">{push.error}</p>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
