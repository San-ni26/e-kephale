"use client";

import { useEffect, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";

interface HealthResponse {
  status: string;
  services: {
    database: boolean;
    redis: boolean;
    s3: boolean;
  };
}

const labels: Record<keyof HealthResponse["services"], string> = {
  database: "PostgreSQL",
  redis: "Redis",
  s3: "S3 / MinIO",
};

const HEALTH_STALE_MS = 30_000;

let healthCache: { data: HealthResponse; at: number } | null = null;

export function HealthStatus() {
  const [health, setHealth] = useState<HealthResponse | null>(
    () => healthCache?.data ?? null,
  );
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (healthCache && Date.now() - healthCache.at < HEALTH_STALE_MS) return;
    let active = true;

    fetch("/api/health", { cache: "no-store" })
      .then((response) => response.json())
      .then((data: HealthResponse) => {
        if (!active) return;
        healthCache = { data, at: Date.now() };
        setHealth(data);
        setFailed(false);
      })
      .catch(() => {
        if (active && !healthCache) setFailed(true);
      });

    return () => {
      active = false;
    };
  }, []);

  if (failed) {
    return (
      <Badge variant="outline" className="font-mono text-xs">
        API indisponible
      </Badge>
    );
  }

  if (!health) {
    return (
      <Badge variant="outline" className="font-mono text-xs">
        Vérification…
      </Badge>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {(Object.keys(labels) as Array<keyof typeof labels>).map((service) => (
        <Badge
          key={service}
          variant={health.services[service] ? "default" : "destructive"}
          className="font-mono text-xs"
        >
          {labels[service]} · {health.services[service] ? "ok" : "down"}
        </Badge>
      ))}
      <Separator orientation="vertical" className="h-4" />
      <Badge
        variant={health.status === "ok" ? "default" : "secondary"}
        className="font-mono text-xs uppercase"
      >
        {health.status}
      </Badge>
    </div>
  );
}
