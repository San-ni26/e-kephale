"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import {
  ArrowLeft,
  Loader2,
  Maximize2,
  MessageCircle,
  Mic,
  Paperclip,
  Plus,
  RefreshCw,
  Search,
  SendHorizontal,
  Store,
  UserRound,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { useAuth } from "@/components/app-shell";
import { formatCategory } from "@/components/map/business-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  MediaViewer,
  type MediaViewerItem,
} from "@/components/messages/media-viewer";
import { VoiceNotePlayer } from "@/components/messages/voice-note-player";
import { Input } from "@/components/ui/input";
import { useCachedQuery } from "@/hooks/use-cached-query";
import { useRealtime } from "@/hooks/use-realtime";
import { useVoiceRecorder } from "@/hooks/use-voice-recorder";
import { getInitials, formatMessageTime, formatShortDate } from "@/lib/format";
import {
  MAX_MESSAGE_IMAGE_BYTES,
  MAX_MESSAGE_VIDEO_BYTES,
} from "@/lib/message-media";
import type {
  Business,
  ChatMessage,
  ConversationSummary,
  ConversationThreadInfo,
  MessageKind,
  UserSearchResult,
} from "@/lib/types";
import { phoneMatchesQuery, phoneSearchDigits } from "@/lib/validation";
import { cn } from "@/lib/utils";

function messageKindLabel(kind?: MessageKind | null): string {
  switch (kind) {
    case "IMAGE":
      return "Photo";
    case "VIDEO":
      return "Vidéo";
    case "AUDIO":
      return "Message vocal";
    default:
      return "";
  }
}

function messagePreview(content: string, kind?: MessageKind | null): string {
  if (kind && kind !== "TEXT") return messageKindLabel(kind);
  return content;
}

function formatVoiceDuration(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

const LIVE_BARS = Array.from({ length: 24 }, (_, index) => ({
  delay: -((index % 6) * 0.11),
  duration: 0.72 + (index % 5) * 0.09,
}));

function conversationTitle(conversation: {
  business: { name: string } | null;
  other: { name: string } | null;
  isBusinessOwner?: boolean;
}): string {
  // Côté boutique, on affiche le nom du client ; côté client, le nom du commerce.
  if (conversation.isBusinessOwner) {
    return conversation.other?.name ?? "Client";
  }
  return conversation.business?.name ?? conversation.other?.name ?? "Discussion";
}

type InboxScope = "personal" | "business";

interface UserSearchPayload {
  users: UserSearchResult[];
}

function NewConversationDialog({
  open,
  onOpenChange,
  onStarted,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onStarted: (conversationId: string) => void;
}) {
  const { user } = useAuth();
  const businessesQuery = useCachedQuery<{ businesses: Business[] }>(
    `businesses:${user?.id ?? "anonymous"}`,
    open ? "/api/businesses" : null,
    {
      enabled: open,
      staleMs: 120_000,
      fallbackError: "Impossible de charger les commerces.",
    },
  );
  const businesses = businessesQuery.data?.businesses ?? [];
  const loading = businessesQuery.loading;
  const [startError, setStartError] = useState<string | null>(null);
  const error = startError ?? businessesQuery.error;
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [startingKey, setStartingKey] = useState<string | null>(null);

  const phoneDigits = phoneSearchDigits(query);
  const trimmedQuery = query.trim();
  const phoneTooShort =
    !phoneDigits &&
    trimmedQuery.length > 0 &&
    /^[+\d\s().-]+$/.test(trimmedQuery);

  useEffect(() => {
    if (!open) return;
    const digits = phoneSearchDigits(query);
    const timer = window.setTimeout(
      () => setDebouncedQuery(digits ? query.trim() : ""),
      digits ? 250 : 0,
    );
    return () => window.clearTimeout(timer);
  }, [open, query]);

  // On envoie la saisie brute au serveur (qui applique la même normalisation)
  // pour que « 00 00 00 4 » ne soit pas tronqué en un suffixe trop court.
  const debouncedPhoneDigits = phoneSearchDigits(debouncedQuery);
  const usersQuery = useCachedQuery<UserSearchPayload>(
    `user-search:${debouncedPhoneDigits ?? "none"}`,
    open && debouncedPhoneDigits
      ? `/api/users/search?q=${encodeURIComponent(debouncedQuery)}`
      : null,
    {
      enabled: open && Boolean(debouncedPhoneDigits),
      staleMs: 60_000,
      fallbackError: "Impossible de rechercher les utilisateurs.",
    },
  );

  const searchedUsers = useMemo(() => {
    if (!phoneDigits) return [];
    const users = usersQuery.data?.users ?? [];
    return users.filter((candidate) =>
      phoneMatchesQuery(candidate.phone, query),
    );
  }, [phoneDigits, query, usersQuery.data]);
  const usersLoading = Boolean(phoneDigits) && (
    usersQuery.loading || debouncedPhoneDigits !== phoneDigits
  );
  const userSearchError =
    phoneDigits && debouncedPhoneDigits === phoneDigits
      ? usersQuery.error
      : null;

  function handleOpenChange(next: boolean) {
    if (!next) {
      setStartError(null);
      setQuery("");
      setDebouncedQuery("");
      setStartingKey(null);
    }
    onOpenChange(next);
  }

  const contactable = businesses.filter((business) => business.canChat);
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return contactable;
    return contactable.filter(
      (business) =>
        `${business.name} ${business.category} ${business.address ?? ""}`
          .toLowerCase()
          .includes(needle) ||
        phoneMatchesQuery(business.phone, query),
    );
  }, [contactable, query]);

  async function startConversation(
    body: { businessId?: string; userId?: string },
    key: string,
  ) {
    if (startingKey) return;
    setStartingKey(key);
    setStartError(null);
    try {
      const response = await fetch("/api/conversations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await response.json().catch(() => null)) as
        | { conversation?: { id: string }; error?: string }
        | null;
      if (!response.ok || !data?.conversation) {
        setStartError(data?.error ?? "Impossible de démarrer la discussion.");
        return;
      }
      handleOpenChange(false);
      onStarted(data.conversation.id);
    } catch {
      setStartError("Impossible de démarrer la discussion.");
    } finally {
      setStartingKey(null);
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="flex max-h-[85dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-md">
        <DialogHeader className="border-b border-border/60 px-5 pb-4 pt-5">
          <DialogTitle>Nouvelle discussion</DialogTitle>
          <DialogDescription>
            Choisissez un commerce ou recherchez un compte utilisateur par son
            numéro de téléphone.
          </DialogDescription>
        </DialogHeader>

        <div className="border-b border-border/60 px-4 py-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Nom du commerce ou numéro de téléphone…"
              className="pl-9"
              aria-label="Rechercher un commerce par nom ou un utilisateur par numéro de téléphone"
            />
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-2">
          {error && (
            <p className="px-3 py-2 text-xs text-destructive">{error}</p>
          )}
          {loading ? (
            <div className="flex h-32 items-center justify-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="size-4 animate-spin" />
              Chargement des commerces…
            </div>
          ) : (
            <div className="space-y-3">
              {phoneTooShort && (
                <p className="px-3 py-2 text-xs text-muted-foreground">
                  Saisissez au moins 7 chiffres pour rechercher un compte
                  utilisateur par téléphone.
                </p>
              )}

              {phoneDigits && (
                <section aria-label="Comptes utilisateurs">
                  <p className="px-3 pb-1 pt-1 font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
                    Comptes utilisateurs
                  </p>
                  {userSearchError && (
                    <p className="px-3 py-1 text-xs text-destructive">
                      {userSearchError}
                    </p>
                  )}
                  {usersLoading ? (
                    <div className="flex items-center gap-2 px-3 py-2.5 text-xs text-muted-foreground">
                      <Loader2 className="size-4 animate-spin" />
                      Recherche…
                    </div>
                  ) : searchedUsers.length === 0 ? (
                    <p className="flex items-center gap-2 px-3 py-2.5 text-xs text-muted-foreground">
                      <UserRound className="size-4 shrink-0" />
                      Aucun compte utilisateur ne correspond à ce numéro.
                    </p>
                  ) : (
                    <ul className="space-y-0.5">
                      {searchedUsers.map((candidate) => {
                        const key = `user:${candidate.id}`;
                        return (
                          <li key={candidate.id}>
                            <button
                              type="button"
                              onClick={() =>
                                void startConversation(
                                  { userId: candidate.id },
                                  key,
                                )
                              }
                              disabled={startingKey !== null}
                              className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
                            >
                              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-[10px] font-semibold">
                                {getInitials(candidate.name)}
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="block truncate text-sm font-medium">
                                  {candidate.name}
                                </span>
                                <span className="block truncate text-[11px] text-muted-foreground">
                                  {candidate.phone}
                                </span>
                              </span>
                              {startingKey === key ? (
                                <Loader2 className="size-4 shrink-0 animate-spin text-muted-foreground" />
                              ) : (
                                <MessageCircle className="size-4 shrink-0 text-muted-foreground" />
                              )}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </section>
              )}

              {filtered.length > 0 && (
                <section aria-label="Commerces">
                  <p className="px-3 pb-1 pt-1 font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
                    Commerces
                  </p>
                  <ul className="space-y-0.5">
                    {filtered.map((business) => {
                      const key = `business:${business.id}`;
                      return (
                        <li key={business.id}>
                          <button
                            type="button"
                            onClick={() =>
                              void startConversation(
                                { businessId: business.id },
                                key,
                              )
                            }
                            disabled={startingKey !== null}
                            className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
                          >
                            <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-[10px] font-semibold">
                              {getInitials(business.name)}
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm font-medium">
                                {business.name}
                              </span>
                              <span className="block truncate text-[11px] text-muted-foreground">
                                {formatCategory(business.category)}
                                {business.address ? ` · ${business.address}` : ""}
                              </span>
                              {business.phone && (
                                <span className="block truncate text-[11px] text-muted-foreground">
                                  {business.phone}
                                </span>
                              )}
                            </span>
                            {startingKey === key ? (
                              <Loader2 className="size-4 shrink-0 animate-spin text-muted-foreground" />
                            ) : (
                              <MessageCircle className="size-4 shrink-0 text-muted-foreground" />
                            )}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              )}

              {filtered.length === 0 && !phoneDigits && !phoneTooShort && (
                <div className="flex h-32 flex-col items-center justify-center gap-2 px-6 text-center">
                  <Store className="size-5 text-muted-foreground" />
                  <p className="text-xs text-muted-foreground">
                    {contactable.length === 0
                      ? "Aucun commerce à contacter pour le moment."
                      : "Aucun commerce ne correspond à votre recherche. Pour un compte utilisateur, saisissez son numéro de téléphone (7 chiffres minimum)."}
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

interface InboxPayload {
  conversations: ConversationSummary[];
  /** Vrai si le compte possède au moins une boutique. */
  hasBusiness?: boolean;
}

interface ThreadPayload {
  conversation: ConversationThreadInfo;
  messages: ChatMessage[];
}

export function MessagesPage() {
  const { user } = useAuth();
  const userId = user?.id ?? "anonymous";
  const [activeId, setActiveId] = useState<string | null>(null);
  const inboxQuery = useCachedQuery<InboxPayload>(
    `conversations:${userId}`,
    "/api/conversations",
    {
      staleMs: 15_000,
      fallbackError: "Impossible de charger les discussions.",
    },
  );
  const threadQuery = useCachedQuery<ThreadPayload>(
    `conversation:${activeId ?? "none"}`,
    activeId ? `/api/conversations/${activeId}/messages` : null,
    {
      enabled: Boolean(activeId),
      staleMs: 5_000,
      fallbackError: "Impossible de charger les messages.",
    },
  );
  const conversations = useMemo(
    () => inboxQuery.data?.conversations ?? [],
    [inboxQuery.data],
  );
  const activeConversation = useMemo(
    () => conversations.find((item) => item.id === activeId) ?? null,
    [conversations, activeId],
  );
  const personalConversations = useMemo(
    () => conversations.filter((item) => !item.isBusinessOwner),
    [conversations],
  );
  const businessConversations = useMemo(
    () => conversations.filter((item) => item.isBusinessOwner),
    [conversations],
  );
  const hasBusiness = inboxQuery.data?.hasBusiness ?? false;
  const inboxLoading = inboxQuery.loading;
  const inboxError = inboxQuery.error;
  const threadInfo = threadQuery.data?.conversation ?? null;
  const messages = useMemo(
    () => threadQuery.data?.messages ?? [],
    [threadQuery.data],
  );
  const threadLoading = threadQuery.loading;
  const threadError = threadQuery.error;
  const mutateInbox = inboxQuery.mutate;
  const mutateThread = threadQuery.mutate;
  const { revalidate: revalidateInbox } = inboxQuery;
  const { revalidate: revalidateThread } = threadQuery;
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [viewerMessageId, setViewerMessageId] = useState<string | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [scope, setScope] = useState<InboxScope>("personal");
  const [query, setQuery] = useState("");

  // L'onglet Boutique n'existe que pour les comptes propriétaires d'un commerce.
  const effectiveScope: InboxScope =
    hasBusiness && scope === "business" ? "business" : "personal";
  const scopedConversations =
    effectiveScope === "business"
      ? businessConversations
      : personalConversations;
  const personalUnread = personalConversations.reduce(
    (total, item) => total + item.unreadCount,
    0,
  );
  const businessUnread = businessConversations.reduce(
    (total, item) => total + item.unreadCount,
    0,
  );

  const activeIdRef = useRef<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  function registerSentMessage(conversationId: string, sent: ChatMessage) {
    if (activeIdRef.current === conversationId) {
      mutateThread((current) => ({
        ...current,
        messages: current.messages.some((message) => message.id === sent.id)
          ? current.messages
          : [...current.messages, sent],
      }));
    }
    mutateInbox((current) => {
      const target = current.conversations.find(
        (item) => item.id === conversationId,
      );
      if (!target) return current;
      const updated: ConversationSummary = {
        ...target,
        lastMessage: {
          id: sent.id,
          content: sent.content,
          kind: sent.kind,
          senderId: sent.sender.id,
          createdAt: sent.createdAt,
        },
        unreadCount: 0,
        updatedAt: sent.createdAt,
      };
      return {
        ...current,
        conversations: [
          updated,
          ...current.conversations.filter((item) => item.id !== conversationId),
        ],
      };
    });
  }

  async function uploadMediaFile(
    source: Blob,
    fileName: string,
    conversationId: string,
  ) {
    if (uploading) return;
    setUploading(true);
    try {
      const file =
        source instanceof File
          ? source
          : new File([source], fileName, {
              type: source.type || "application/octet-stream",
            });
      const formData = new FormData();
      formData.append("file", file, fileName);
      const response = await fetch(`/api/conversations/${conversationId}/media`, {
        method: "POST",
        body: formData,
      });
      const data = (await response.json().catch(() => null)) as
        | { message?: ChatMessage; error?: string }
        | null;
      if (!response.ok || !data?.message) {
        toast.error(data?.error ?? "Impossible d'envoyer le fichier.");
        return;
      }
      registerSentMessage(conversationId, data.message);
    } catch {
      toast.error("Impossible d'envoyer le fichier. Vérifiez votre connexion.");
    } finally {
      setUploading(false);
    }
  }

  const {
    recording,
    seconds: recordingSeconds,
    start: startRecording,
    stop: stopRecording,
    cancel: cancelRecording,
  } = useVoiceRecorder({
    onRecorded: (blob, fileName) => {
      const conversationId = activeIdRef.current;
      if (!conversationId) return;
      void uploadMediaFile(blob, fileName, conversationId);
    },
    onError: (message) => toast.error(message),
  });

  useEffect(() => {
    activeIdRef.current = activeId;
  }, [activeId]);

  const markRead = useCallback(async (conversationId: string) => {
    await fetch(`/api/conversations/${conversationId}/read`, {
      method: "POST",
    }).catch(() => undefined);
  }, []);

  // Temps réel : recharge silencieuse de la boîte de réception et du fil ouvert.
  useRealtime(() => {
    void revalidateInbox();
    if (activeIdRef.current) void revalidateThread();
  });

  // Optional ?c= conversation id at mount.
  useEffect(() => {
    let cancelled = false;

    async function bootstrap() {
      await Promise.resolve();
      if (cancelled) return;
      const requested = new URLSearchParams(window.location.search).get("c");
      if (requested) {
        activeIdRef.current = requested;
        setActiveId(requested);
      }
    }

    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, []);

  // Marque le fil ouvert comme lu dès que ses données sont disponibles.
  useEffect(() => {
    if (!activeId || !threadQuery.data) return;
    void markRead(activeId);
    mutateInbox((current) => {
      const hasUnread = current.conversations.some(
        (item) => item.id === activeId && item.unreadCount > 0,
      );
      if (!hasUnread) return current;
      return {
        ...current,
        conversations: current.conversations.map((item) =>
          item.id === activeId ? { ...item, unreadCount: 0 } : item,
        ),
      };
    });
  }, [activeId, threadQuery.data, markRead, mutateInbox]);

  // Repli par polling si le flux SSE est indisponible : boîte toutes les 30 s.
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void revalidateInbox();
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [revalidateInbox]);

  // Repli par polling du fil ouvert toutes les 15 s.
  useEffect(() => {
    if (!activeId) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      if (activeIdRef.current) void revalidateThread();
    }, 15_000);
    return () => window.clearInterval(timer);
  }, [activeId, revalidateThread]);

  // Keep the latest message in view.
  useEffect(() => {
    const container = scrollRef.current;
    if (!container) return;
    container.scrollTop = container.scrollHeight;
  }, [messages.length, activeId, threadLoading]);

  const selectConversation = useCallback(
    (conversationId: string) => {
      const target = conversations.find((item) => item.id === conversationId);
      if (target) setScope(target.isBusinessOwner ? "business" : "personal");
      cancelRecording();
      activeIdRef.current = conversationId;
      setActiveId(conversationId);
      setDraft("");
      setViewerMessageId(null);
      window.history.replaceState(null, "", `/messages?c=${conversationId}`);
    },
    [cancelRecording, conversations],
  );

  const leaveConversation = useCallback(() => {
    if (activeConversation) {
      setScope(activeConversation.isBusinessOwner ? "business" : "personal");
    }
    cancelRecording();
    activeIdRef.current = null;
    setActiveId(null);
    setDraft("");
    setViewerMessageId(null);
    window.history.replaceState(null, "", "/messages");
    void revalidateInbox();
  }, [activeConversation, cancelRecording, revalidateInbox]);

  const handleStarted = useCallback(
    (conversationId: string) => {
      setScope("personal");
      selectConversation(conversationId);
      void revalidateInbox();
    },
    [revalidateInbox, selectConversation],
  );

  async function handleSend(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    const conversationId = activeId;
    const content = draft.trim();
    if (!conversationId || !content || sending) return;

    setSending(true);
    try {
      const response = await fetch(
        `/api/conversations/${conversationId}/messages`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ content }),
        },
      );
      const data = (await response.json().catch(() => null)) as
        | { message?: ChatMessage; error?: string }
        | null;
      if (!response.ok || !data?.message) {
        toast.error(data?.error ?? "Impossible d'envoyer le message.");
        return;
      }

      const sent = data.message;
      registerSentMessage(conversationId, sent);
      if (activeIdRef.current === conversationId) {
        setDraft("");
      }
    } catch {
      toast.error("Impossible d'envoyer le message. Vérifiez votre connexion.");
    } finally {
      setSending(false);
    }
  }

  function handleFileSelected(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    const conversationId = activeIdRef.current;
    if (!file || !conversationId) return;

    const mime = file.type.split(";")[0]?.trim().toLowerCase() ?? "";
    if (mime.startsWith("image/")) {
      if (file.size > MAX_MESSAGE_IMAGE_BYTES) {
        toast.error("L'image dépasse la taille maximale autorisée (5 Mo).");
        return;
      }
    } else if (mime.startsWith("video/")) {
      if (file.size > MAX_MESSAGE_VIDEO_BYTES) {
        toast.error("La vidéo dépasse la taille maximale autorisée (30 Mo).");
        return;
      }
    } else {
      toast.error(
        "Formats acceptés : photos (JPEG, PNG, WebP) et vidéos (MP4, MOV, WebM).",
      );
      return;
    }

    void uploadMediaFile(file, file.name, conversationId);
  }

  const filteredConversations = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return scopedConversations;
    return scopedConversations.filter((conversation) => {
      const title = conversationTitle(conversation).toLowerCase();
      const preview = messagePreview(
        conversation.lastMessage?.content ?? "",
        conversation.lastMessage?.kind,
      ).toLowerCase();
      return (
        title.includes(needle) ||
        preview.includes(needle) ||
        phoneMatchesQuery(conversation.business?.phone, query) ||
        phoneMatchesQuery(conversation.other?.phone, query)
      );
    });
  }, [scopedConversations, query]);

  const mediaMessages = useMemo<MediaViewerItem[]>(
    () =>
      messages.flatMap((message) => {
        if (
          (message.kind !== "IMAGE" && message.kind !== "VIDEO") ||
          !message.mediaUrl
        ) {
          return [];
        }
        return [
          {
            id: message.id,
            kind: message.kind,
            url: message.mediaUrl,
            senderName: message.sender.name,
            createdAt: message.createdAt,
            isMine: message.isMine,
          },
        ];
      }),
    [messages],
  );

  const threadTitle = threadInfo
    ? conversationTitle(threadInfo)
    : activeConversation
      ? conversationTitle(activeConversation)
      : "Discussion";
  const threadBusiness = threadInfo?.business ?? activeConversation?.business ?? null;
  const threadIsBusinessOwner =
    threadInfo?.isBusinessOwner ?? activeConversation?.isBusinessOwner ?? false;
  const threadSubtitle = threadIsBusinessOwner
    ? threadBusiness
      ? `Client · ${threadBusiness.name}`
      : "Client"
    : threadBusiness
      ? `${formatCategory(threadBusiness.category)} · Commerce`
      : threadInfo?.other
        ? "Particulier"
        : activeConversation?.other
          ? "Particulier"
          : "";

  return (
    <div className="flex h-full min-h-0">
      {/* Conversation list */}
      <aside
        className={cn(
          "min-h-0 w-full flex-col border-border/60 bg-background lg:flex lg:w-[340px] lg:shrink-0 lg:border-r xl:w-[380px]",
          activeId ? "hidden" : "flex",
        )}
      >
        <div className="space-y-3 border-b border-border/60 px-4 py-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.24em] text-muted-foreground">
                Messagerie
              </p>
              <h1 className="mt-0.5 text-xl font-semibold tracking-tight">
                Discussions
              </h1>
            </div>
            {effectiveScope === "personal" && (
              <Button size="sm" onClick={() => setNewOpen(true)}>
                <Plus />
                <span className="hidden sm:inline">Nouveau</span>
                <span className="sr-only sm:hidden">Nouvelle discussion</span>
              </Button>
            )}
          </div>
          {hasBusiness && (
            <div
              className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1"
              aria-label="Séparer les messages personnels et de la boutique"
            >
              <button
                type="button"
                aria-pressed={effectiveScope === "personal"}
                onClick={() => {
                  setScope("personal");
                  setNewOpen(false);
                }}
                className={cn(
                  "inline-flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  effectiveScope === "personal"
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <UserRound className="size-3.5" />
                Personnel
                {personalUnread > 0 && (
                  <span className="flex min-w-4 items-center justify-center rounded-full bg-primary px-1 py-0.5 text-[9px] font-semibold leading-none text-primary-foreground">
                    {personalUnread > 99 ? "99+" : personalUnread}
                  </span>
                )}
              </button>
              <button
                type="button"
                aria-pressed={effectiveScope === "business"}
                onClick={() => {
                  setScope("business");
                  setNewOpen(false);
                }}
                className={cn(
                  "inline-flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  effectiveScope === "business"
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Store className="size-3.5" />
                Boutique
                {businessUnread > 0 && (
                  <span className="flex min-w-4 items-center justify-center rounded-full bg-primary px-1 py-0.5 text-[9px] font-semibold leading-none text-primary-foreground">
                    {businessUnread > 99 ? "99+" : businessUnread}
                  </span>
                )}
              </button>
            </div>
          )}
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={
                effectiveScope === "business"
                  ? "Rechercher un client ou un numéro…"
                  : "Rechercher ou saisir un numéro…"
              }
              className="pl-9"
              aria-label={
                effectiveScope === "business"
                  ? "Rechercher une discussion boutique par client ou numéro de téléphone"
                  : "Rechercher une discussion par nom ou numéro de téléphone"
              }
            />
          </div>
        </div>

        <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto">
          {inboxLoading ? (
            <div className="flex h-40 items-center justify-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="size-4 animate-spin" />
              Chargement des discussions…
            </div>
          ) : inboxError ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
              <p className="text-xs text-muted-foreground">{inboxError}</p>
              <Button
                size="sm"
                variant="outline"
                onClick={() => void inboxQuery.refresh()}
              >
                <RefreshCw />
                Réessayer
              </Button>
            </div>
          ) : filteredConversations.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 px-6 py-12 text-center">
              <span className="flex size-12 items-center justify-center rounded-full bg-muted">
                <MessageCircle className="size-5 text-muted-foreground" />
              </span>
              <div>
                <p className="text-sm font-medium">
                  {scopedConversations.length === 0
                    ? effectiveScope === "business"
                      ? "Aucune discussion boutique"
                      : "Aucune discussion"
                    : "Aucun résultat"}
                </p>
                <p className="mt-1 max-w-[230px] text-xs leading-5 text-muted-foreground">
                  {scopedConversations.length === 0
                    ? effectiveScope === "business"
                      ? "Les messages envoyés par vos clients apparaîtront ici, séparés de vos messages personnels."
                      : "Contactez un commerce depuis la carte ou démarrez une discussion par numéro de téléphone."
                    : "Essayez un autre mot-clé."}
                </p>
              </div>
              {effectiveScope === "personal" && scopedConversations.length === 0 && (
                <Button size="sm" variant="outline" onClick={() => setNewOpen(true)}>
                  <Plus />
                  Démarrer une discussion
                </Button>
              )}
            </div>
          ) : (
            <ul className="divide-y divide-border/50">
              {filteredConversations.map((conversation) => {
                const active = conversation.id === activeId;
                const title = conversationTitle(conversation);
                const last = conversation.lastMessage;
                const previewBody = last
                  ? `${last.senderId === user?.id ? "Vous : " : ""}${messagePreview(last.content, last.kind)}`
                  : "Aucun message pour l'instant";
                const preview =
                  conversation.isBusinessOwner && conversation.business
                    ? `${conversation.business.name} · ${previewBody}`
                    : previewBody;
                return (
                  <li key={conversation.id}>
                    <button
                      type="button"
                      onClick={() => selectConversation(conversation.id)}
                      className={cn(
                        "flex w-full items-center gap-3 px-4 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                        active ? "bg-muted" : "hover:bg-muted/50",
                      )}
                    >
                      <span
                        className={cn(
                          "flex size-10 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold",
                          active
                            ? "bg-primary text-primary-foreground"
                            : "bg-muted text-foreground",
                        )}
                      >
                        {getInitials(title)}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline justify-between gap-2">
                          <span
                            className={cn(
                              "truncate text-sm",
                              conversation.unreadCount > 0
                                ? "font-semibold"
                                : "font-medium",
                            )}
                          >
                            {title}
                          </span>
                          <span className="shrink-0 text-[10px] text-muted-foreground">
                            {formatShortDate(conversation.updatedAt)}
                          </span>
                        </span>
                        <span className="mt-0.5 flex items-center justify-between gap-2">
                          <span
                            className={cn(
                              "truncate text-xs",
                              conversation.unreadCount > 0
                                ? "font-medium text-foreground"
                                : "text-muted-foreground",
                            )}
                          >
                            {preview}
                          </span>
                          {conversation.unreadCount > 0 && (
                            <span className="flex min-w-5 shrink-0 items-center justify-center rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-semibold leading-none text-primary-foreground">
                              {conversation.unreadCount > 99
                                ? "99+"
                                : conversation.unreadCount}
                            </span>
                          )}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </aside>

      {/* Thread */}
      <section
        className={cn(
          "min-h-0 min-w-0 flex-1 flex-col bg-background",
          activeId ? "flex" : "hidden lg:flex",
        )}
      >
        {!activeId ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
            <span className="flex size-14 items-center justify-center rounded-2xl border border-border/70 bg-muted/50">
              <MessageCircle className="size-6 text-muted-foreground" />
            </span>
            <div>
              <p className="text-sm font-medium">Vos messages</p>
              <p className="mx-auto mt-1 max-w-xs text-xs leading-5 text-muted-foreground">
                Sélectionnez une discussion pour lire et répondre, ou démarrez
                une nouvelle conversation avec un commerce.
              </p>
            </div>
            <Button size="sm" variant="outline" onClick={() => setNewOpen(true)}>
              <Plus />
              Nouvelle discussion
            </Button>
          </div>
        ) : (
          <>
            <header className="flex shrink-0 items-center gap-3 border-b border-border/60 bg-background px-3 py-3 sm:px-5">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="shrink-0 lg:hidden"
                onClick={leaveConversation}
                aria-label="Retour aux discussions"
              >
                <ArrowLeft className="size-5" />
              </Button>
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-[11px] font-semibold">
                {getInitials(threadTitle)}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold leading-tight">
                  {threadTitle}
                </p>
                <p className="mt-0.5 flex items-center gap-1.5 truncate text-[11px] text-muted-foreground">
                  {threadSubtitle}
                </p>
              </div>
              {threadBusiness && (
                <Badge variant="secondary" className="hidden shrink-0 rounded-full sm:inline-flex">
                  {threadIsBusinessOwner ? (
                    <UserRound className="size-3" />
                  ) : (
                    <Store className="size-3" />
                  )}
                  {threadIsBusinessOwner ? "Client" : "Commerce"}
                </Badge>
              )}
            </header>

            <div
              ref={scrollRef}
              className="min-h-0 flex-1 overflow-y-auto px-3 py-4 sm:px-6"
            >
              {threadLoading ? (
                <div className="flex h-full items-center justify-center gap-2 text-xs text-muted-foreground">
                  <Loader2 className="size-4 animate-spin" />
                  Chargement des messages…
                </div>
              ) : threadError ? (
                <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
                  <p className="text-sm text-muted-foreground">{threadError}</p>
                  <Button size="sm" variant="outline" onClick={leaveConversation}>
                    Retour aux discussions
                  </Button>
                </div>
              ) : messages.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center">
                  <MessageCircle className="size-5 text-muted-foreground" />
                  <p className="text-sm font-medium">Démarrez la conversation</p>
                  <p className="max-w-xs text-xs leading-5 text-muted-foreground">
                    Envoyez un premier message à {threadTitle}.
                  </p>
                </div>
              ) : (
                <div className="mx-auto flex max-w-3xl flex-col gap-1.5">
                  {messages.map((message, index) => {
                    const previous = messages[index - 1];
                    const showSender =
                      !message.isMine &&
                      (!previous || previous.isMine || previous.sender.id !== message.sender.id);
                    return (
                      <div
                        key={message.id}
                        className={cn(
                          "flex flex-col",
                          message.isMine ? "items-end" : "items-start",
                          previous && previous.sender.id === message.sender.id && !message.isMine
                            ? "mt-0"
                            : "mt-3 first:mt-0",
                        )}
                      >
                        {showSender && (
                          <span className="mb-1 px-1 text-[10px] font-medium text-muted-foreground">
                            {message.isMine ? "Vous" : message.sender.name}
                          </span>
                        )}
                        <div
                          className={cn(
                            "max-w-[85%] overflow-hidden rounded-2xl text-sm leading-6 shadow-sm sm:max-w-[70%]",
                            message.isMine
                              ? "rounded-br-md bg-primary text-primary-foreground"
                              : "rounded-bl-md border border-border/60 bg-muted/70 text-foreground",
                          )}
                        >
                          {message.kind === "IMAGE" && message.mediaUrl ? (
                            <button
                              type="button"
                              onClick={() => setViewerMessageId(message.id)}
                              aria-label="Afficher la photo en grand dans la discussion"
                              className="group relative block w-full cursor-zoom-in p-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1"
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={message.mediaUrl}
                                alt="Photo envoyée"
                                loading="lazy"
                                decoding="async"
                                className="max-h-80 w-auto max-w-full rounded-xl object-cover"
                              />
                              <span
                                aria-hidden="true"
                                className="pointer-events-none absolute bottom-3 right-3 flex size-7 items-center justify-center rounded-full bg-black/55 text-white opacity-80 backdrop-blur transition-opacity group-hover:opacity-100 sm:opacity-0 sm:group-hover:opacity-100"
                              >
                                <Maximize2 className="size-3.5" />
                              </span>
                            </button>
                          ) : message.kind === "VIDEO" && message.mediaUrl ? (
                            <div className="relative p-1">
                              <video
                                src={message.mediaUrl}
                                controls
                                playsInline
                                preload="metadata"
                                className="max-h-80 w-full max-w-sm rounded-xl bg-black"
                              />
                              <button
                                type="button"
                                onClick={() => setViewerMessageId(message.id)}
                                aria-label="Regarder la vidéo en grand dans la discussion"
                                className="absolute right-3 top-3 flex size-8 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur transition-colors hover:bg-black/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
                              >
                                <Maximize2 className="size-3.5" />
                              </button>
                            </div>
                          ) : message.kind === "AUDIO" && message.mediaUrl ? (
                            <VoiceNotePlayer
                              src={message.mediaUrl}
                              seed={message.id}
                              isMine={message.isMine}
                            />
                          ) : (
                            <p className="whitespace-pre-wrap break-words px-3.5 py-2.5">
                              {message.content}
                            </p>
                          )}
                        </div>
                        <span className="mt-1 px-1 text-[10px] text-muted-foreground">
                          {formatMessageTime(message.createdAt)}
                        </span>
                      </div>
                    );
                  })}
                  <div ref={messagesEndRef} />
                </div>
              )}
            </div>

            <form
              onSubmit={handleSend}
              className="shrink-0 border-t border-border/60 bg-background px-3 py-3 sm:px-5"
            >
              {recording ? (
                <div className="mx-auto flex max-w-3xl items-center gap-2.5 rounded-2xl border border-border bg-card px-2.5 py-2 shadow-sm sm:gap-3 sm:px-3">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-9 shrink-0 rounded-full hover:bg-destructive/10 hover:text-destructive"
                    onClick={cancelRecording}
                    aria-label="Annuler l'enregistrement vocal"
                  >
                    <X className="size-4" />
                  </Button>
                  <span className="flex shrink-0 items-center gap-1.5 rounded-full bg-red-500/10 px-2 py-1 text-xs font-semibold tabular-nums text-red-500">
                    <span className="size-2 animate-pulse rounded-full bg-red-500" />
                    {formatVoiceDuration(recordingSeconds)}
                  </span>
                  <div
                    className="flex h-7 min-w-0 flex-1 items-center justify-center gap-[3px] overflow-hidden"
                    aria-hidden="true"
                  >
                    {LIVE_BARS.map((bar, index) => (
                      <span
                        key={index}
                        className="ek-voice-live-bar w-[3px] shrink-0 rounded-full bg-red-500/80"
                        style={{
                          animationDelay: `${bar.delay}s`,
                          animationDuration: `${bar.duration}s`,
                        }}
                      />
                    ))}
                  </div>
                  <span className="hidden shrink-0 text-[11px] text-muted-foreground sm:inline">
                    2:00 max
                  </span>
                  <Button
                    type="button"
                    size="icon"
                    className="size-9 shrink-0 rounded-full"
                    onClick={stopRecording}
                    aria-label="Arrêter et envoyer le message vocal"
                  >
                    <SendHorizontal className="size-4" />
                  </Button>
                </div>
              ) : (
                <div className="mx-auto flex max-w-3xl items-end gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime,video/webm"
                    className="hidden"
                    onChange={handleFileSelected}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="size-11 shrink-0 rounded-xl"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={
                      uploading || threadLoading || Boolean(threadError)
                    }
                    aria-label="Joindre une photo ou une vidéo"
                  >
                    {uploading ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      <Paperclip className="size-4" />
                    )}
                  </Button>
                  <textarea
                    value={draft}
                    onChange={(event) => setDraft(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" && !event.shiftKey) {
                        event.preventDefault();
                        void handleSend();
                      }
                    }}
                    placeholder="Écrire un message…"
                    aria-label="Votre message"
                    rows={1}
                    maxLength={2000}
                    disabled={threadLoading || uploading || Boolean(threadError)}
                    className="max-h-32 min-h-11 min-w-0 flex-1 resize-none field-sizing-content rounded-xl border border-input bg-background px-3.5 py-2.5 text-sm leading-6 shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="size-11 shrink-0 rounded-xl"
                    onClick={() => void startRecording()}
                    disabled={uploading || threadLoading || Boolean(threadError)}
                    aria-label="Enregistrer un message vocal"
                  >
                    <Mic className="size-4" />
                  </Button>
                  <Button
                    type="submit"
                    size="icon"
                    className="size-11 shrink-0 rounded-xl"
                    disabled={
                      sending ||
                      uploading ||
                      threadLoading ||
                      Boolean(threadError) ||
                      draft.trim().length === 0
                    }
                    aria-label="Envoyer le message"
                  >
                    {sending ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      <SendHorizontal className="size-4" />
                    )}
                  </Button>
                </div>
              )}
              <p className="mx-auto mt-1.5 hidden max-w-3xl px-1 text-[10px] text-muted-foreground sm:block">
                {recording
                  ? "Enregistrement en cours — envoyez ou annulez votre message vocal."
                  : "Entrée pour envoyer · Maj + Entrée pour un retour à la ligne · Joignez photos et vidéos ou enregistrez un vocal"}
              </p>
            </form>
          </>
        )}
      </section>

      <NewConversationDialog
        open={newOpen}
        onOpenChange={setNewOpen}
        onStarted={handleStarted}
      />
      <MediaViewer
        items={mediaMessages}
        activeId={viewerMessageId}
        onActiveIdChange={setViewerMessageId}
        onOpenChange={(open) => {
          if (!open) setViewerMessageId(null);
        }}
      />
    </div>
  );
}
