"use client";

import { Bell, BellOff, X } from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { usePushNotifications } from "@/hooks/use-push-notifications";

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
      localStorage.setItem("push-prompt-dismissed", "true");
      return;
    }

    // Vérifier si l'utilisateur a déjà été invité
    const dismissed = localStorage.getItem("push-prompt-dismissed");
    if (dismissed) {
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
  }, [push.isSupported, push.isSubscribed, push.isLoading]);

  const handleEnable = async () => {
    const success = await push.subscribe();
    if (success) {
      setShowPrompt(false);
      setIsDismissed(true);
      localStorage.setItem("push-prompt-dismissed", "true");
    } else {
      // Échec de l'abonnement, mais on masque quand même l'alerte
      // pour ne pas continuer à harceler l'utilisateur
      setShowPrompt(false);
      setIsDismissed(true);
      localStorage.setItem("push-prompt-dismissed", "true");
      
      // Afficher l'erreur si disponible
      if (push.error) {
        console.error("[Push Prompt] Erreur:", push.error);
      }
    }
  };

  const handleDismiss = () => {
    setShowPrompt(false);
    setIsDismissed(true);
    localStorage.setItem("push-prompt-dismissed", "true");
  };

  if (!showPrompt || isDismissed) {
    return null;
  }

  return (
    <div className="fixed bottom-20 left-4 right-4 z-50 mx-auto max-w-md animate-in slide-in-from-bottom-5 lg:left-auto lg:right-8">
      <div className="rounded-xl border bg-card p-4 shadow-lg">
        <div className="flex items-start gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/10">
            <Bell className="size-5 text-primary" />
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="font-semibold">Activer les notifications</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Recevez des alertes pour vos messages, commandes et livraisons même
              quand l'application est fermée.
            </p>
            <div className="mt-3 flex gap-2">
              <Button
                size="sm"
                onClick={handleEnable}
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
 * Composant de paramètre pour activer/désactiver les notifications push.
 * À utiliser dans la page des paramètres.
 */
export function PushNotificationToggle() {
  const push = usePushNotifications();

  if (!push.isSupported) {
    return (
      <div className="flex items-center gap-3 rounded-lg border border-dashed p-4">
        <BellOff className="size-5 text-muted-foreground" />
        <div className="flex-1">
          <p className="text-sm font-medium">Notifications push non disponibles</p>
          <p className="text-xs text-muted-foreground">
            Votre navigateur ne supporte pas les notifications push.
          </p>
        </div>
      </div>
    );
  }

  const handleToggle = async () => {
    if (push.isSubscribed) {
      await push.unsubscribe();
    } else {
      await push.subscribe();
    }
  };

  return (
    <div className="flex items-center justify-between rounded-lg border p-4">
      <div className="flex items-center gap-3">
        <Bell className="size-5 text-muted-foreground" />
        <div>
          <p className="text-sm font-medium">Notifications push</p>
          <p className="text-xs text-muted-foreground">
            {push.isSubscribed
              ? "Vous recevez des notifications sur cet appareil"
              : "Activez pour recevoir des alertes"}
          </p>
        </div>
      </div>
      <Button
        size="sm"
        variant={push.isSubscribed ? "destructive" : "default"}
        onClick={handleToggle}
        disabled={push.isLoading}
      >
        {push.isLoading
          ? "..."
          : push.isSubscribed
            ? "Désactiver"
            : "Activer"}
      </Button>
    </div>
  );
}
