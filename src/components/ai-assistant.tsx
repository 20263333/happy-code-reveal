import { useRef, useState, useEffect, createContext, useContext } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  ArrowUp,
  ImagePlus,
  X,
  Loader2,
  Trash2,
  Mic,
  Square,
  Maximize2,
  Minimize2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import {
  Conversation,
  ConversationContent,
  ConversationScrollButton,
} from "@/components/ai-elements/conversation";
import { Message, MessageContent, MessageResponse } from "@/components/ai-elements/message";
import {
  PromptInput,
  PromptInputTextarea,
  PromptInputFooter,
  PromptInputSubmit,
  usePromptInputAttachments,
  type PromptInputMessage,
} from "@/components/ai-elements/prompt-input";
import { CHAT_UPLOAD_BYTES, prepareChatImage, type ChatImage } from "@/lib/ai-chat-image";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import {
  sendAiChatMessage,
  getAiChatHistory,
  getAiCredits,
  clearAiChatHistory,
  getAiPendingActions,
  resolveAiAction,
} from "@/lib/ai-chat.functions";
import { AiActionReview } from "@/components/ai-action-review";
import { useT } from "@/lib/i18n";
import { useAuth } from "@/hooks/use-auth";
import { transcribeAudio } from "@/lib/ai-transcribe.functions";

import { AgentFace } from "@/components/agent-face";
import { agentStateFor, type AgentState } from "@/lib/agent-state";
import { AiWelcome } from "@/components/ai-welcome";

interface AiAssistantContextValue {
  open: boolean;
  state: AgentState;
  setState: (state: AgentState) => void;
  setOpen: (v: boolean) => void;
  welcoming: boolean;
  setWelcoming: (v: boolean) => void;
}

const AiAssistantContext = createContext<AiAssistantContextValue>({
  open: false,
  state: "idle",
  setState: () => {},
  setOpen: () => {},
  welcoming: false,
  setWelcoming: () => {},
});

export function AiAssistantProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<AgentState>("idle");
  const [welcoming, setWelcoming] = useState(false);
  return (
    <AiAssistantContext.Provider value={{ open, setOpen, state, setState, welcoming, setWelcoming }}>
      {children}
    </AiAssistantContext.Provider>
  );
}

export function AiAssistantButton({ show }: { show?: boolean }) {
  const { open, setOpen, state, welcoming } = useContext(AiAssistantContext);
  const { tr } = useT();
  if (!show) return null;
  return (
    <Button
      variant="outline"
      type="button"
      onClick={() => setOpen(!open)}
      className="h-10 w-10 shrink-0 rounded-full border-border bg-background p-0 text-foreground shadow-xs hover:bg-muted"
      aria-label="AI Ёрдамчӣ"
      aria-expanded={open}
      title={tr("AI-помощник")}
    >
      <AgentFace state={welcoming ? "speaking" : state} />
    </Button>
  );
}

export function AiAssistantGreeting() {
  const { setWelcoming } = useContext(AiAssistantContext);
  return <AiWelcome onSpeaking={setWelcoming} />;
}

function ImageAttachments({ disabled }: { disabled: boolean }) {
  const attachments = usePromptInputAttachments();
  const { tr } = useT();
  return (
    <div className="flex flex-wrap items-center gap-2 px-4 pt-3">
      <Button
        type="button"
        size="icon-sm"
        variant="ghost"
        disabled={disabled || attachments.files.length >= 1}
        onClick={attachments.openFileDialog}
        aria-label={tr("Добавить фото")}
        title={tr("Добавить фото")}
      >
        <ImagePlus />
      </Button>
      {attachments.files.map((file) => (
        <div
          key={file.id}
          className="relative flex min-w-0 items-center gap-2 rounded-xl border border-border p-1"
        >
          <img
            src={file.url}
            alt={tr("Выбранное фото")}
            className="h-14 w-14 rounded-lg object-cover"
          />
          <span className="max-w-32 truncate text-xs">{file.filename}</span>
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            disabled={disabled}
            onClick={() => attachments.remove(file.id)}
            aria-label={tr("Удалить фото")}
          >
            <X />
          </Button>
        </div>
      ))}
    </div>
  );
}
function ImageAwareSubmit({
  text,
  busy,
  pending,
}: {
  text: string;
  busy: boolean;
  pending: boolean;
}) {
  const { files } = usePromptInputAttachments();
  const { tr } = useT();
  return (
    <PromptInputSubmit
      aria-label={tr("Отправить сообщение")}
      className="rounded-full"
      status={pending ? "submitted" : "ready"}
      disabled={(!text.trim() && !files.length) || busy}
    >
      {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowUp className="h-4 w-4" />}
    </PromptInputSubmit>
  );
}

export function AiAssistant() {
  const { open, setOpen, setState } = useContext(AiAssistantContext);
  const [input, setInput] = useState("");
  const [preparingImage, setPreparingImage] = useState(false);
  const [focused, setFocused] = useState(false);
  const [sleeping, setSleeping] = useState(false);
  const [activityTick, setActivityTick] = useState(0);
  const [reaction, setReaction] = useState<"speaking" | "happy" | null>(null);
  const wake = () => {
    setSleeping(false);
    setActivityTick((t) => t + 1);
  };
  const [expanded, setExpanded] = useState(true);
  const qc = useQueryClient();
  const { tr } = useT();
  const { user, companyId } = useAuth();
  const historyKey = ["ai-chat-history", companyId, user?.id];
  const actionKey = ["ai-actions", companyId, user?.id];

  const sendFn = useServerFn(sendAiChatMessage);
  const historyFn = useServerFn(getAiChatHistory);
  const creditsFn = useServerFn(getAiCredits);
  const clearFn = useServerFn(clearAiChatHistory);
  const pendingFn = useServerFn(getAiPendingActions);
  const resolveFn = useServerFn(resolveAiAction);
  const transcribeFn = useServerFn(transcribeAudio);

  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);

  const stopTracks = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  };

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mime = MediaRecorder.isTypeSupported("audio/webm")
        ? "audio/webm"
        : MediaRecorder.isTypeSupported("audio/mp4")
          ? "audio/mp4"
          : "";
      const rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      chunksRef.current = [];
      rec.ondataavailable = (e) => {
        if (e.data.size) chunksRef.current.push(e.data);
      };
      rec.onstop = async () => {
        stopTracks();
        const blob = new Blob(chunksRef.current, { type: rec.mimeType || "audio/webm" });
        if (blob.size < 1000) {
          toast.error("Сабт хеле кӯтоҳ буд");
          return;
        }
        setTranscribing(true);
        try {
          const buf = await blob.arrayBuffer();
          let bin = "";
          const bytes = new Uint8Array(buf);
          for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
          const base64 = btoa(bin);
          const res = await transcribeFn({ data: { base64, mime: blob.type } });
          const text = (res?.text ?? "").trim();
          if (text) setInput((prev) => (prev ? prev + " " : "") + text);
          else toast.error("Матн ёфт нашуд");
        } catch (e) {
          toast.error(tr(e instanceof Error ? e.message : "Хатогии транскрипсия"));
        } finally {
          setTranscribing(false);
        }
      };
      rec.start();
      recorderRef.current = rec;
      setRecording(true);
    } catch {
      toast.error("Дастрасӣ ба микрофон нест");
      stopTracks();
    }
  };

  const stopRecording = () => {
    recorderRef.current?.stop();
    recorderRef.current = null;
    setRecording(false);
  };

  const { data: history = [], isFetching: fetchingHistory } = useQuery({
    queryKey: historyKey,
    queryFn: () => historyFn(),
    enabled: open,
  });
  const { data: credits } = useQuery({
    queryKey: ["ai-credits", companyId, user?.id],
    queryFn: () => creditsFn(),
    enabled: open,
  });

  const { data: actions = [], error: actionsError } = useQuery({
    queryKey: actionKey,
    queryFn: () => pendingFn(),
    enabled: open,
  });
  const resolve = useMutation({
    mutationFn: (data: { id: string; confirm: boolean }) => resolveFn({ data }),
    onSuccess: (result) => {
      setReaction(result.cancelled ? null : "happy");
      qc.invalidateQueries();
      toast.success(tr(result.cancelled ? "Изменения отменены" : "Изменения сохранены"));
    },
    onError: (error: Error) => {
      qc.invalidateQueries({ queryKey: actionKey });
      toast.error(error.message);
    },
  });

  const send = useMutation({
    mutationFn: ({ text, images }: { text: string; images: ChatImage[] }) => {
      const path = typeof window !== "undefined" ? window.location.pathname : "";
      const match = path.match(/\/projects\/([0-9a-fA-F-]{36})(?:\/|$)/);
      return sendFn({
        data: { text, images, currentProjectId: match?.[1] ?? null, currentPath: path },
      });
    },
    onMutate: async ({ text, images }: { text: string; images: ChatImage[] }) => {
      setReaction(null);
      await qc.cancelQueries({ queryKey: historyKey });
      const prev = qc.getQueryData<typeof history>(historyKey) ?? [];
      const optimistic = [
        ...prev,
        {
          id: `tmp-${Date.now()}`,
          role: "user",
          content: text,
          images,
          created_at: new Date().toISOString(),
        },
      ];
      qc.setQueryData(historyKey, optimistic);
      setInput("");
      return { prev };
    },
    onSuccess: () => {
      setReaction("speaking");
      qc.invalidateQueries({ queryKey: historyKey });
      qc.invalidateQueries({ queryKey: actionKey });
      qc.invalidateQueries({ queryKey: ["ai-credits"] });
    },
    onError: (e: Error, _vars, ctx) => {
      if (ctx?.prev) qc.setQueryData(historyKey, ctx.prev);
      setInput((current) => current || _vars.text);
      qc.invalidateQueries({ queryKey: historyKey });
      qc.invalidateQueries({ queryKey: actionKey });
      const msg = e?.message ?? "";
      if (msg.includes("no_credits")) {
        toast.error("Кредитҳо тамом шуданд. Пакет харидорӣ кунед: /ai-credits");
      } else {
        toast.error(tr(msg || "Хатогӣ"));
      }
    },
  });

  const clear = useMutation({
    mutationFn: () => clearFn(),
    onSuccess: () => qc.invalidateQueries({ queryKey: historyKey }),
  });

  const submit = async ({ files }: PromptInputMessage) => {
    if (send.isPending || resolve.isPending || preparingImage || recording || transcribing)
      throw new Error("busy");
    const text = input.trim();
    if (!text && !files.length) throw new Error("empty");
    setPreparingImage(files.length > 0);
    try {
      const images = await Promise.all(files.map(prepareChatImage));
      await send.mutateAsync({ text, images });
    } catch (error) {
      if (!send.isPending && error instanceof Error) toast.error(tr(error.message));
      throw error;
    } finally {
      setPreparingImage(false);
    }
  };

  const state = agentStateFor({
    recording,
    transcribing,
    preparingImage,
    sending: send.isPending,
    sendingImage: Boolean(send.variables?.images.length),
    resolving: resolve.isPending,
    fetching: open && fetchingHistory,
    clearing: clear.isPending,
    reaction,
    focused: open && focused,
    sleeping,
  });
  useEffect(() => {
    setState(state);
  }, [state, setState]);
  useEffect(() => {
    if (!reaction) return;
    const timer = window.setTimeout(
      () => setReaction(reaction === "speaking" ? "happy" : null),
      reaction === "speaking" ? 4000 : 2000,
    );
    return () => window.clearTimeout(timer);
  }, [reaction]);
  useEffect(() => {
    setSleeping(false);
    if (
      recording ||
      transcribing ||
      preparingImage ||
      send.isPending ||
      resolve.isPending ||
      clear.isPending ||
      fetchingHistory ||
      reaction
    )
      return;
    const timer = window.setTimeout(() => setSleeping(true), 60000);
    return () => window.clearTimeout(timer);
  }, [
    open,
    input,
    activityTick,
    recording,
    transcribing,
    preparingImage,
    send.isPending,
    resolve.isPending,
    clear.isPending,
    fetchingHistory,
    reaction,
  ]);

  const freeLeft = credits ? Math.max(0, credits.free_limit - credits.free_used) : 0;
  const totalLeft = freeLeft + (credits?.paid_balance ?? 0);

  if (!open) return null;

  const empty = history.length === 0 && !send.isPending && actions.length === 0;
  return (
    <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-foreground/20 backdrop-blur-sm" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          onPointerDown={wake}
          onKeyDown={wake}
          className={cn(
            "fixed z-50 flex min-h-0 flex-col overflow-hidden border border-border bg-background text-foreground shadow-2xl outline-none",
            expanded
              ? "inset-2 rounded-3xl sm:inset-5"
              : "bottom-3 right-3 h-[min(680px,calc(100dvh-24px))] w-[min(520px,calc(100vw-24px))] rounded-3xl",
          )}
        >
          <div className="flex shrink-0 items-center justify-between gap-3 px-5 py-4 sm:px-7">
            <div className="flex min-w-0 items-center gap-2.5">
              <AgentFace state={state} />
              <DialogPrimitive.Title className="truncate text-sm font-semibold">
                {tr("AI-помощник")}
              </DialogPrimitive.Title>
            </div>
            <div className="flex shrink-0 items-center gap-1 rounded-full border border-border bg-card p-1 shadow-xs">
              <Button
                size="icon-sm"
                variant="ghost"
                className="rounded-full"
                onClick={() => clear.mutate()}
                aria-label={tr("Очистить историю")}
                title={tr("Очистить историю")}
                disabled={!history.length || send.isPending || resolve.isPending}
              >
                <Trash2 />
              </Button>
              <Button
                size="icon-sm"
                variant="ghost"
                className="rounded-full"
                onClick={() => setExpanded(!expanded)}
                aria-label={tr(expanded ? "Свернуть чат" : "Развернуть чат")}
                title={tr(expanded ? "Свернуть чат" : "Развернуть чат")}
              >
                {expanded ? <Minimize2 /> : <Maximize2 />}
              </Button>
              <DialogPrimitive.Close asChild>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  className="rounded-full"
                  aria-label={tr("Закрыть чат")}
                  title={tr("Закрыть чат")}
                >
                  <X />
                </Button>
              </DialogPrimitive.Close>
            </div>
          </div>
          <div
            className={cn(
              "flex min-h-0 flex-1 flex-col",
              empty && "justify-center overflow-y-auto",
            )}
          >
            {empty ? (
              <div className="mx-auto flex w-full max-w-3xl shrink-0 flex-col items-center gap-5 px-5 pt-8 pb-7 text-center">
                <AgentFace large state={state} />
                <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
                  {tr("Я вас слушаю")}
                </h2>
                <p className="text-sm text-muted-foreground">{tr("Чем помочь в BINO SOZ?")}</p>
              </div>
            ) : (
              <Conversation className="min-h-0" aria-label={tr("История чата")}>
                <ConversationContent className="mx-auto w-full max-w-3xl gap-6 px-5 py-6 sm:px-8">
                  {history.map((m) => (
                    <Message key={m.id} from={m.role === "user" ? "user" : "assistant"}>
                      <MessageContent
                        className={
                          m.role === "user"
                            ? "group-[.is-user]:rounded-2xl group-[.is-user]:bg-primary group-[.is-user]:text-primary-foreground"
                            : "w-full"
                        }
                      >
                        {m.role === "assistant" ? (
                          <MessageResponse>{m.content}</MessageResponse>
                        ) : (
                          <div className="space-y-2">
                            {m.images?.map((image: ChatImage) => (
                              <img
                                key={image.url}
                                src={image.url}
                                alt={image.name || tr("Отправленное фото")}
                                className="max-h-72 w-auto max-w-full rounded-xl object-contain"
                              />
                            ))}
                            {m.content && (
                              <div className="whitespace-pre-wrap break-words">{m.content}</div>
                            )}
                          </div>
                        )}
                      </MessageContent>
                    </Message>
                  ))}
                  {actionsError && (
                    <p className="text-xs text-destructive">{actionsError.message}</p>
                  )}
                  {actions.map((action) => (
                    <div key={action.id} className="rounded-xl border border-border p-4">
                      <p className="mb-2 text-xs font-semibold text-primary">
                        {tr("Изменения ожидают подтверждения")}
                      </p>
                      <AiActionReview preview={action.preview} />
                      <div className="mt-3 flex flex-wrap gap-2">
                        <Button
                          size="sm"
                          onClick={() => resolve.mutate({ id: action.id, confirm: true })}
                          disabled={resolve.isPending || send.isPending}
                        >
                          {resolve.isPending && resolve.variables?.id === action.id && (
                            <Loader2 className="mr-1 h-3 w-3 animate-spin" />
                          )}
                          {tr("Подтвердить изменения")}
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => resolve.mutate({ id: action.id, confirm: false })}
                          disabled={resolve.isPending || send.isPending}
                        >
                          {tr("Отменить изменения")}
                        </Button>
                      </div>
                    </div>
                  ))}
                  {send.isPending && (
                    <div
                      role="status"
                      className="flex items-center gap-2 text-sm text-muted-foreground"
                    >
                      <Loader2 className="h-4 w-4 animate-spin" />
                      {tr("Думаю…")}
                    </div>
                  )}
                </ConversationContent>
                <ConversationScrollButton aria-label={tr("К последнему сообщению")} />
              </Conversation>
            )}
            <div
              className={cn(
                "mx-auto w-full max-w-3xl shrink-0 px-4 pb-5 sm:px-8 sm:pb-7",
                empty ? "pt-0" : "pt-3",
              )}
            >
              {send.error && (
                <p role="alert" className="mb-2 break-words text-xs text-destructive">
                  {tr(send.error.message)}
                </p>
              )}
              {credits && totalLeft === 0 && (
                <div className="mb-2 rounded-md bg-destructive/10 p-2 text-xs text-destructive">
                  Кредитҳо тамом шуданд. Пакет харидорӣ кунед:{" "}
                  <a href="/ai-credits" className="underline">
                    AI Кредитҳо
                  </a>
                </div>
              )}
              <PromptInput
                onSubmit={submit}
                accept="image/jpeg,image/png,image/webp"
                maxFiles={1}
                maxFileSize={CHAT_UPLOAD_BYTES}
                onError={() => toast.error(tr("Добавьте одно фото JPG, PNG или WebP до 6 МБ"))}
                className="rounded-3xl [&_[data-slot=input-group]]:rounded-3xl [&_[data-slot=input-group]]:bg-card [&_[data-slot=input-group]]:has-[[data-slot=input-group-control]:focus-visible]:border-agent-end [&_[data-slot=input-group]]:has-[[data-slot=input-group-control]:focus-visible]:ring-agent-end/30"
              >
                <ImageAttachments
                  disabled={send.isPending || resolve.isPending || preparingImage}
                />
                <PromptInputTextarea
                  value={input}
                  onFocus={() => {
                    setFocused(true);
                    wake();
                  }}
                  onBlur={() => setFocused(false)}
                  onChange={(e) => setInput(e.target.value)}
                  aria-label={tr("Напишите сообщение…")}
                  placeholder={
                    transcribing
                      ? "Транскрипсия…"
                      : recording
                        ? "Сабт шуда истодааст…"
                        : tr("Напишите сообщение…")
                  }
                  className="min-h-20 max-h-40 px-5 pt-4 text-base"
                  disabled={send.isPending || resolve.isPending || recording || transcribing}
                />
                <PromptInputFooter className="justify-between px-3 pb-3">
                  <span className="text-[11px] text-muted-foreground">
                    {credits ? `${totalLeft} ${tr("кредитов")}` : "BINO SOZ"}
                  </span>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      size="icon-sm"
                      variant={recording ? "destructive" : "ghost"}
                      className="rounded-full"
                      onClick={recording ? stopRecording : startRecording}
                      disabled={send.isPending || resolve.isPending || transcribing}
                      aria-label={recording ? "Сабтро қатъ кун" : "Овоз сабт кун"}
                      title={recording ? "Сабтро қатъ кун" : "Овоз сабт кун"}
                    >
                      {transcribing ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : recording ? (
                        <Square />
                      ) : (
                        <Mic />
                      )}
                    </Button>
                    <ImageAwareSubmit
                      text={input}
                      pending={send.isPending || preparingImage}
                      busy={
                        send.isPending ||
                        preparingImage ||
                        resolve.isPending ||
                        recording ||
                        transcribing
                      }
                    />
                  </div>
                </PromptInputFooter>
              </PromptInput>
            </div>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
