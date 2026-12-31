"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { MAX_MESSAGE_AUDIO_BYTES } from "@/lib/message-media";

export const MAX_VOICE_SECONDS = 120;

interface VoiceRecorderOptions {
  onRecorded: (blob: Blob, fileName: string) => void;
  onError: (message: string) => void;
  maxSeconds?: number;
}

export interface VoiceRecorder {
  recording: boolean;
  seconds: number;
  start: () => Promise<void>;
  stop: () => void;
  cancel: () => void;
}

function audioFileName(mimeType: string): string {
  const mime = mimeType.split(";")[0]?.trim().toLowerCase() ?? "";
  switch (mime) {
    case "audio/mp4":
      return "vocal.m4a";
    case "audio/ogg":
      return "vocal.ogg";
    case "audio/mpeg":
      return "vocal.mp3";
    case "audio/wav":
      return "vocal.wav";
    default:
      return "vocal.webm";
  }
}

/**
 * Enregistrement d'une note vocale via MediaRecorder (micro autorisé par la
 * Permissions-Policy pour l'origine de l'application). L'audio est libéré dès
 * l'arrêt ou le démontage du composant.
 */
export function useVoiceRecorder({
  onRecorded,
  onError,
  maxSeconds = MAX_VOICE_SECONDS,
}: VoiceRecorderOptions): VoiceRecorder {
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const cancelRef = useRef(false);
  const mountedRef = useRef(true);
  const callbacksRef = useRef({ onRecorded, onError });

  useEffect(() => {
    callbacksRef.current = { onRecorded, onError };
  }, [onRecorded, onError]);

  const release = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }, []);

  const stop = useCallback(() => {
    cancelRef.current = false;
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      recorder.stop();
      return;
    }
    release();
    if (mountedRef.current) {
      setRecording(false);
      setSeconds(0);
    }
  }, [release]);

  const cancel = useCallback(() => {
    cancelRef.current = true;
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      recorder.stop();
      return;
    }
    chunksRef.current = [];
    release();
    if (mountedRef.current) {
      setRecording(false);
      setSeconds(0);
    }
  }, [release]);

  const start = useCallback(async () => {
    if (recorderRef.current && recorderRef.current.state !== "inactive") return;

    if (
      typeof MediaRecorder === "undefined" ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      callbacksRef.current.onError(
        "L'enregistrement vocal n'est pas pris en charge par ce navigateur.",
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mountedRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      const candidates = [
        "audio/webm;codecs=opus",
        "audio/webm",
        "audio/ogg;codecs=opus",
        "audio/mp4",
      ];
      const mimeType =
        typeof MediaRecorder.isTypeSupported === "function"
          ? candidates.find((type) => MediaRecorder.isTypeSupported(type))
          : undefined;

      let recorder: MediaRecorder;
      try {
        recorder = mimeType
          ? new MediaRecorder(stream, { mimeType })
          : new MediaRecorder(stream);
      } catch {
        recorder = new MediaRecorder(stream);
      }

      streamRef.current = stream;
      chunksRef.current = [];
      cancelRef.current = false;
      let elapsed = 0;

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.onerror = () => {
        cancelRef.current = true;
        callbacksRef.current.onError("L'enregistrement vocal a échoué.");
      };
      recorder.onstop = () => {
        const wasCancelled = cancelRef.current;
        const chunks = chunksRef.current;
        chunksRef.current = [];
        const type = recorder.mimeType || mimeType || "audio/webm";
        release();
        recorderRef.current = null;
        if (mountedRef.current) {
          setRecording(false);
          setSeconds(0);
        }
        if (wasCancelled || chunks.length === 0 || !mountedRef.current) return;
        const blob = new Blob(chunks, { type });
        if (blob.size > MAX_MESSAGE_AUDIO_BYTES) {
          callbacksRef.current.onError(
            "Le message vocal est trop long ou trop lourd (10 Mo max).",
          );
          return;
        }
        callbacksRef.current.onRecorded(blob, audioFileName(type));
      };

      recorder.start();
      recorderRef.current = recorder;
      setRecording(true);
      setSeconds(0);

      timerRef.current = window.setInterval(() => {
        elapsed += 1;
        if (mountedRef.current) setSeconds(elapsed);
        if (elapsed >= maxSeconds) {
          cancelRef.current = false;
          const active = recorderRef.current;
          if (active && active.state !== "inactive") active.stop();
        }
      }, 1000);
    } catch (error) {
      const name =
        typeof error === "object" && error && "name" in error
          ? (error as { name?: string }).name
          : "";
      const message =
        name === "NotAllowedError" || name === "SecurityError"
          ? "Accès au microphone refusé. Autorisez le micro pour envoyer un message vocal."
          : "Impossible de démarrer l'enregistrement vocal.";
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      callbacksRef.current.onError(message);
    }
  }, [maxSeconds, release]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      cancelRef.current = true;
      const recorder = recorderRef.current;
      if (recorder && recorder.state !== "inactive") {
        try {
          recorder.stop();
        } catch {
          // Enregistreur déjà arrêté.
        }
      }
      recorderRef.current = null;
      release();
    };
  }, [release]);

  return { recording, seconds, start, stop, cancel };
}
