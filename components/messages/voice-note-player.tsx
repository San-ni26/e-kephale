"use client";

import {
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type SyntheticEvent,
} from "react";
import { Pause, Play } from "lucide-react";

import { cn } from "@/lib/utils";

const BAR_COUNT = 26;

/** Formate une durée en mm:ss (ex. 0:07, 1:24). */
function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "0:00";
  const total = Math.floor(seconds);
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return `${minutes}:${String(rest).padStart(2, "0")}`;
}

/**
 * Génère une onde de forme stable (même message = même dessin) à partir de
 * l'identifiant du message, avec une enveloppe douce pour un rendu naturel.
 */
function buildWaveform(seed: string): number[] {
  let hash = 2166136261;
  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }

  const bars: number[] = [];
  for (let index = 0; index < BAR_COUNT; index += 1) {
    hash ^= hash << 13;
    hash ^= hash >>> 17;
    hash ^= hash << 5;
    const noise = Math.abs(hash) % 100;
    const envelope =
      0.6 + 0.4 * Math.sin((Math.PI * (index + 0.5)) / BAR_COUNT);
    bars.push(30 + Math.round((noise / 100) * 70 * envelope));
  }
  return bars;
}

interface VoiceNotePlayerProps {
  src: string;
  /** Identifiant du message : sert de graine pour l'onde de forme. */
  seed: string;
  isMine: boolean;
}

/**
 * Lecteur de note vocale façon Snapchat : bouton lecture/pause circulaire,
 * onde de forme cliquable (seek) et durée courant / total.
 */
export function VoiceNotePlayer({ src, seed, isMine }: VoiceNotePlayerProps) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const scrubbingRef = useRef(false);

  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(0);
  const [failed, setFailed] = useState(false);

  const bars = useMemo(() => buildWaveform(seed), [seed]);
  const progress =
    duration > 0 ? Math.min(1, Math.max(0, current / duration)) : 0;

  function applyDuration(audio: HTMLAudioElement) {
    if (Number.isFinite(audio.duration) && audio.duration > 0) {
      setDuration((previous) =>
        Math.abs(previous - audio.duration) > 0.05 ? audio.duration : previous,
      );
    }
  }

  function handleLoadedMetadata(event: SyntheticEvent<HTMLAudioElement>) {
    const audio = event.currentTarget;
    applyDuration(audio);
    // Certains navigateurs (WebM MediaRecorder) exposent une durée infinie
    // tant que le fichier n'a pas été parcouru.
    if (audio.duration === Infinity) {
      const resolveDuration = () => {
        audio.removeEventListener("timeupdate", resolveDuration);
        applyDuration(audio);
        try {
          audio.currentTime = 0;
        } catch {
          // Ignoré : simple remise à zéro.
        }
        setCurrent(0);
      };
      audio.addEventListener("timeupdate", resolveDuration);
      try {
        audio.currentTime = 1e101;
      } catch {
        // Ignoré : le lecteur affichera 0:00.
      }
    }
  }

  async function togglePlayback() {
    const audio = audioRef.current;
    if (!audio) return;

    if (playing) {
      audio.pause();
      return;
    }

    if (audio.ended || (duration > 0 && audio.currentTime >= duration - 0.05)) {
      audio.currentTime = 0;
      setCurrent(0);
    }

    try {
      await audio.play();
      setFailed(false);
    } catch {
      setFailed(true);
      setPlaying(false);
    }
  }

  function seekToClientX(clientX: number) {
    const audio = audioRef.current;
    const track = trackRef.current;
    if (!audio || !track || duration <= 0) return;

    const rect = track.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.min(
      1,
      Math.max(0, (clientX - rect.left) / rect.width),
    );
    const next = ratio * duration;
    try {
      audio.currentTime = next;
    } catch {
      return;
    }
    setCurrent(next);
    if (next < duration) setPlaying(!audio.paused);
  }

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    if (duration <= 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    scrubbingRef.current = true;
    seekToClientX(event.clientX);
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    if (!scrubbingRef.current) return;
    seekToClientX(event.clientX);
  }

  function handlePointerEnd(event: PointerEvent<HTMLDivElement>) {
    if (!scrubbingRef.current) return;
    scrubbingRef.current = false;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const audio = audioRef.current;
    if (!audio) return;

    if (event.key === " " || event.key === "Enter") {
      event.preventDefault();
      void togglePlayback();
      return;
    }

    if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      if (duration <= 0) return;
      event.preventDefault();
      const delta = event.key === "ArrowRight" ? 5 : -5;
      const next = Math.min(duration, Math.max(0, current + delta));
      try {
        audio.currentTime = next;
      } catch {
        return;
      }
      setCurrent(next);
      return;
    }

    if (event.key === "Home" || event.key === "End") {
      if (duration <= 0) return;
      event.preventDefault();
      const next = event.key === "End" ? duration : 0;
      try {
        audio.currentTime = next;
      } catch {
        return;
      }
      setCurrent(next);
    }
  }

  return (
    <div
      className={cn(
        "flex min-w-[232px] max-w-[320px] items-center gap-2.5 px-2.5 py-2",
      )}
    >
      <audio
        ref={audioRef}
        src={src}
        preload="metadata"
        onLoadedMetadata={handleLoadedMetadata}
        onDurationChange={(event) => applyDuration(event.currentTarget)}
        onTimeUpdate={(event) => {
          if (!scrubbingRef.current) setCurrent(event.currentTarget.currentTime);
        }}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={(event) => {
          setPlaying(false);
          setCurrent(0);
          try {
            event.currentTarget.currentTime = 0;
          } catch {
            // Ignoré.
          }
        }}
        onError={() => {
          setFailed(true);
          setPlaying(false);
        }}
      />

      <button
        type="button"
        onClick={() => void togglePlayback()}
        aria-label={
          failed
            ? "Réessayer la lecture du message vocal"
            : playing
              ? "Mettre en pause le message vocal"
              : "Lire le message vocal"
        }
        className={cn(
          "flex size-9 shrink-0 items-center justify-center rounded-full shadow-sm transition-transform active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1",
          isMine
            ? "bg-primary-foreground text-primary hover:bg-primary-foreground/90 focus-visible:ring-offset-primary"
            : "bg-foreground text-background hover:bg-foreground/90",
        )}
      >
        {playing ? (
          <Pause className="size-4 fill-current" />
        ) : (
          <Play className="ml-0.5 size-4 fill-current" />
        )}
      </button>

      <div
        ref={trackRef}
        role="slider"
        tabIndex={0}
        aria-label="Position de lecture du message vocal"
        aria-valuemin={0}
        aria-valuemax={Math.round(duration)}
        aria-valuenow={Math.round(current)}
        aria-valuetext={`${formatDuration(current)} sur ${formatDuration(duration)}`}
        aria-disabled={duration <= 0}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        onKeyDown={handleKeyDown}
        className={cn(
          "flex h-7 min-w-0 flex-1 touch-none select-none items-center gap-[2px] rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring/70",
          duration > 0 ? "cursor-pointer" : "cursor-default",
        )}
      >
        {bars.map((height, index) => {
          const filled = (index + 0.5) / BAR_COUNT <= progress;
          return (
            <span
              key={index}
              aria-hidden="true"
              style={{ height: `${height}%` }}
              className={cn(
                "min-w-0 flex-1 rounded-full transition-colors duration-150",
                filled
                  ? isMine
                    ? "bg-primary-foreground"
                    : "bg-foreground"
                  : isMine
                    ? "bg-primary-foreground/30"
                    : "bg-muted-foreground/35",
              )}
            />
          );
        })}
      </div>

      <span
        className={cn(
          "shrink-0 text-[10px] font-medium tabular-nums tracking-tight",
          isMine ? "text-primary-foreground/80" : "text-muted-foreground",
        )}
      >
        {failed
          ? "Indisponible"
          : duration > 0
            ? `${formatDuration(current)} / ${formatDuration(duration)}`
            : "0:00"}
      </span>
    </div>
  );
}
