"use client";

import { useState, type FormEvent } from "react";
import { Loader2, Navigation, Truck, UserCheck } from "lucide-react";
import { toast } from "sonner";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { DeliveryProfileView } from "@/lib/types";

interface DeliveryRegisterFormProps {
  onRegistered: (profile: DeliveryProfileView, message?: string) => void;
}

export function DeliveryRegisterForm({
  onRegistered,
}: DeliveryRegisterFormProps) {
  const [mode, setMode] = useState<"independent" | "matricule">("independent");
  const [matricule, setMatricule] = useState("");
  const [vehicle, setVehicle] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const response = await fetch("/api/delivery/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          mode === "independent"
            ? { mode, vehicle: vehicle || null }
            : { mode, matricule, vehicle: vehicle || null },
        ),
      });
      const data = (await response.json().catch(() => null)) as
        | {
            deliverer?: DeliveryProfileView;
            message?: string;
            error?: string;
          }
        | null;
      if (!response.ok || !data?.deliverer) {
        setError(data?.error ?? "Impossible d'activer votre espace livreur.");
        return;
      }
      toast.success(data.message ?? "Votre espace livreur est actif.");
      onRegistered(data.deliverer, data.message);
    } catch {
      setError("Impossible d'activer votre espace livreur.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <div className="grid gap-2 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => setMode("independent")}
          aria-pressed={mode === "independent"}
          className={`rounded-xl border p-3 text-left transition-colors ${
            mode === "independent"
              ? "border-primary bg-primary text-primary-foreground"
              : "border-border hover:bg-muted"
          }`}
        >
          <span className="flex items-center gap-2 text-sm font-semibold">
            <Navigation className="size-4" />
            Livreur indépendant
          </span>
          <span
            className={`mt-1 block text-[11px] leading-5 ${
              mode === "independent"
                ? "text-primary-foreground/80"
                : "text-muted-foreground"
            }`}
          >
            Sans boutique associée : vous voyez toutes les commandes en attente.
          </span>
        </button>
        <button
          type="button"
          onClick={() => setMode("matricule")}
          aria-pressed={mode === "matricule"}
          className={`rounded-xl border p-3 text-left transition-colors ${
            mode === "matricule"
              ? "border-primary bg-primary text-primary-foreground"
              : "border-border hover:bg-muted"
          }`}
        >
          <span className="flex items-center gap-2 text-sm font-semibold">
            <UserCheck className="size-4" />
            Livreur d&apos;une boutique
          </span>
          <span
            className={`mt-1 block text-[11px] leading-5 ${
              mode === "matricule"
                ? "text-primary-foreground/80"
                : "text-muted-foreground"
            }`}
          >
            Saisissez le matricule à 5 caractères fourni par le commerce.
          </span>
        </button>
      </div>

      {mode === "matricule" && (
        <div className="space-y-2">
          <Label htmlFor="delivery-matricule">Matricule de la boutique</Label>
          <Input
            id="delivery-matricule"
            value={matricule}
            onChange={(event) =>
              setMatricule(event.target.value.toUpperCase().slice(0, 5))
            }
            placeholder="Ex. LK7P2"
            maxLength={5}
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            className="font-mono uppercase tracking-[0.3em]"
            required
            disabled={submitting}
          />
        </div>
      )}

      <div className="space-y-2">
        <Label htmlFor="delivery-vehicle">Véhicule (optionnel)</Label>
        <Input
          id="delivery-vehicle"
          value={vehicle}
          onChange={(event) => setVehicle(event.target.value)}
          placeholder="Ex. Moto, vélo, à pied…"
          maxLength={40}
          disabled={submitting}
        />
      </div>

      <Button type="submit" className="w-full" disabled={submitting}>
        {submitting ? (
          <>
            <Loader2 className="animate-spin" />
            Activation…
          </>
        ) : (
          <>
            <Truck />
            Activer mon espace livreur
          </>
        )}
      </Button>
    </form>
  );
}
