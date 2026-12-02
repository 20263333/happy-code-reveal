import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { withDeploymentSchema } from "@/lib/deployment-schema";
import { useAuth } from "@/hooks/use-auth";
import { PageHeader, EmptyState } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { MessageCircle, Send, Settings, ScrollText, Paperclip, Trash2, Copy, Check, Link2, Key } from "lucide-react";
import { toast } from "sonner";
import { wappiWebhookUrl } from "@/lib/wappi-events";
import { sendWhatsappMessage, deleteWhatsappChat } from "@/lib/whatsapp.functions";
import { NewBadge } from "@/components/new-badge";
import { backfillWhatsappAvatars } from "@/lib/whatsapp-avatars.functions";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

export const Route = createFileRoute("/_app/whatsapp")({
  head: () => ({
    meta: [
      { title: "WhatsApp (Wappi) — Binosoz.tj" },
      { property: "og:title", content: "WhatsApp — Binosoz.tj" },
      { property: "og:description", content: "Чатҳои WhatsApp-и мизоҷон дар CRM." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      {
        name: "description",
        content: "Чатҳои WhatsApp-и мизоҷон дар CRM: паёмҳои воридотӣ ва содиротӣ.",
      },
    ],
  }),
  component: WhatsappPage,
});

const STATUS_LABEL: Record<string, string> = {
  pending: "⏳",
  sent: "✓",
  delivered: "✓✓",
  read: "✓✓ хонда шуд",
  undelivered: "⚠️ нарасид",
  failed: "✕ хато",
};

function fmtTime(v?: string | null) {
  if (!v) return "";
  const d = new Date(v);
  return d.toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

function WhatsappPage() {
  const { companyId, user, isOwner, isPlatformAdmin, isDirector } = useAuth();
  const qc = useQueryClient();
  const [activeId, setActiveId] = useState<string | null>(null);
  const [text, setText] = useState("");
  const send = useServerFn(sendWhatsappMessage);
  const endRef = useRef<HTMLDivElement>(null);

  const { data: allChats = [], error: chatsError } = useQuery({
    queryKey: ["wa-chats", companyId],
    enabled: !!companyId,
    refetchInterval: 10000,
    staleTime: 5000,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      if (!companyId) return [];
      const { data, error } = await supabase
        .from("whatsapp_chats")
        .select("id, customer_id, phone, display_name, avatar_url, last_direction, last_message_at, last_message_text, unread_count")
        .eq("company_id", companyId)
        .order("last_message_at", { ascending: false, nullsFirst: false })
        .limit(500);
      if (error) throw error;
      return data ?? [];
    },
  });

  // Рекорди менеҷерии корбари ҷорӣ (агар вай менеҷери фурӯш бошад)
  const { data: myManager } = useQuery({
    queryKey: ["wa-my-manager", companyId, user?.id, user?.email],
    enabled: !!companyId && !!user,
    queryFn: async () => {
      const email = (user!.email ?? "").toLowerCase();
      const { data } = await (supabase as any)
        .from("sales_team_members")
        .select("id")
        .eq("company_id", companyId!)
        .eq("kind", "manager")
        .eq("is_active", true)
        .or(`user_id.eq.${user!.id},email.eq.${email}`);
      return (data ?? [])[0] ?? null;
    },
  });

  const isPrivileged = !!(isOwner || isPlatformAdmin || isDirector);

  // Лидҳои таъиншуда ба ин менеҷер (барои филтри чатҳо)
  const { data: myCustomers = [] } = useQuery({
    queryKey: ["wa-my-customers", companyId, myManager?.id],
    enabled: !!companyId && !!myManager && !isPrivileged,
    queryFn: async () => {
      const { data } = await (supabase as any)
        .from("customers")
        .select("id, phone")
        .eq("company_id", companyId!)
        .eq("assigned_manager_id", myManager!.id);
      return data ?? [];
    },
  });

  const chats = useMemo(() => {
    let list = allChats as any[];
    // Менеҷер танҳо чатҳои лидҳои худашро мебинад
    if (!isPrivileged && myManager) {
      const ids = new Set(myCustomers.map((c: any) => c.id));
      const phones = new Set(
        myCustomers.map((c: any) => String(c.phone ?? "").replace(/\D/g, "")).filter(Boolean),
      );
      list = list.filter(
        (c) =>
          (c.customer_id && ids.has(c.customer_id)) ||
          phones.has(String(c.phone ?? "").replace(/\D/g, "")),
      );
    }
    // Аввал чатҳои беҷавоб (охирин паём воридотӣ), баъд ҷавобдодашудаҳо
    return [...list].sort((a, b) => {
      const aUn = a.last_direction === "incoming" ? 0 : 1;
      const bUn = b.last_direction === "incoming" ? 0 : 1;
      if (aUn !== bUn) return aUn - bUn;
      return new Date(b.last_message_at ?? 0).getTime() - new Date(a.last_message_at ?? 0).getTime();
    });
  }, [allChats, isPrivileged, myManager, myCustomers]);

  const active = useMemo(() => chats.find((c: any) => c.id === activeId) ?? null, [chats, activeId]);

  const { data: messages = [] } = useQuery({
    queryKey: ["wa-messages", activeId, companyId],
    enabled: !!activeId,
    refetchInterval: 5000,
    staleTime: 2500,
    queryFn: async () => {
      if (!companyId || !activeId) return [];
      const { data, error } = await supabase
        .from("whatsapp_messages")
        .select("id, direction, body, media_url, media_meta, message_type, status, sent_at")
        .eq("chat_id", activeId).eq("company_id", companyId)
        .order("sent_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return (data ?? []).slice().reverse();
    },
  });

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, activeId]);

  // Кушодани чат: сабзак мемонад, танҳо рақам гум мешавад.
  // unread_count дар база танҳо ҳангоми ҶАВОБ (outgoing) сифр мешавад.
  // seenCounts[chatId] = чанд паёми нохонударо менеҷер аллакай дидааст.
  const [seenCounts, setSeenCounts] = useState<Record<string, number>>({});
  useEffect(() => {
    if (!activeId) return;
    const current = chats.find((c: any) => c.id === activeId)?.unread_count ?? 0;
    setSeenCounts((prev) => {
      const seen = prev[activeId] ?? 0;
      return current > seen ? { ...prev, [activeId]: current } : prev;
    });
  }, [activeId, chats]);

  const sendMut = useMutation({
    mutationFn: async () => {
      if (!activeId || !text.trim()) return;
      await send({ data: { chatRowId: activeId, body: text.trim() } });
    },
    onSuccess: () => {
      setText("");
      qc.invalidateQueries({ queryKey: ["wa-messages", activeId] });
      qc.invalidateQueries({ queryKey: ["wa-chats", companyId] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Фиристодан ноком шуд"),
  });

  const deleteChatFn = useServerFn(deleteWhatsappChat);
  const deleteChatMut = useMutation({
    mutationFn: async (payload: { chatId: string; alsoDeleteCustomer?: boolean }) => {
      await deleteChatFn({ data: payload });
    },
    onSuccess: () => {
      toast.success("Чат бомуваффақият нест карда шуд");
      setActiveId(null);
      qc.invalidateQueries({ queryKey: ["wa-chats"] });
      qc.invalidateQueries({ queryKey: ["wa-messages"] });
      qc.invalidateQueries({ queryKey: ["crm-funnel"] });
      qc.invalidateQueries({ queryKey: ["crm-customers"] });
      qc.invalidateQueries({ queryKey: ["customers"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Нест кардани чат ноком шуд"),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="WhatsApp (Wappi)"
        subtitle="Паёмҳои воридотӣ ва содиротии WhatsApp дар як ҷо. Мизоҷи нав автоматӣ сохта мешавад."
      />

      <Tabs defaultValue="chats">
        <TabsList>
          <TabsTrigger value="chats"><MessageCircle className="h-4 w-4 mr-1" />Чатҳо</TabsTrigger>
          {isPrivileged && <TabsTrigger value="settings"><Settings className="h-4 w-4 mr-1" />Танзимот</TabsTrigger>}
          <TabsTrigger value="logs"><ScrollText className="h-4 w-4 mr-1" />Журнал</TabsTrigger>
        </TabsList>

        <TabsContent value="chats" className="mt-4">
          {chatsError ? <div role="alert" className="text-destructive">Чатҳо бор нашуданд: {chatsError.message}</div> : chats.length === 0 ? (
            <EmptyState
              icon={MessageCircle}
              title="Ҳоло чат нест"
              description="Аз рақами дигар ба WhatsApp-и ширкат паём фиристед — чат худкор пайдо мешавад."
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-[320px_1fr] gap-4">
              <div className="rounded-xl border border-border divide-y divide-border max-h-[70vh] overflow-y-auto">
                {chats.map((c: any) => (
                  <button
                    key={c.id}
                    onClick={() => setActiveId(c.id)}
                    className={`w-full text-left p-3 hover:bg-muted/60 transition ${
                      c.id === activeId ? "bg-muted" : ""
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-sm truncate">
                        {c.display_name || `+${c.phone}`}
                      </span>
                      {(() => {
                        const unread = c.unread_count ?? 0;
                        const pending = unread - (seenCounts[c.id] ?? 0);
                        if (pending > 0)
                          return (
                            <span className="shrink-0 min-w-6 h-6 px-1.5 rounded-full bg-green-500 text-white text-xs font-semibold flex items-center justify-center">
                              {pending}
                            </span>
                          );
                        if (unread > 0)
                          return (
                            <span
                              title="Дида шуд, ҷавоб дода нашудааст"
                              className="shrink-0 w-2.5 h-2.5 rounded-full bg-green-500"
                            />
                          );
                        return null;
                      })()}
                    </div>
                    <div className="text-xs text-muted-foreground truncate mt-1">
                      {c.last_message_text ?? "—"}
                    </div>
                    <div className="text-[10px] text-muted-foreground mt-1">
                      {fmtTime(c.last_message_at)}
                    </div>
                  </button>
                ))}
              </div>

              <div className="rounded-xl border border-border flex flex-col max-h-[70vh]">
                {!active ? (
                  <div className="flex-1 flex items-center justify-center text-sm text-muted-foreground p-8">
                    Чатро интихоб кунед
                  </div>
                ) : (
                  <>
                    <div className="border-b border-border p-3 flex items-center justify-between">
                      <div>
                        <div className="font-medium">{active.display_name || `+${active.phone}`}</div>
                        <div className="text-xs text-muted-foreground">+{active.phone}</div>
                      </div>
                      {isPrivileged && (
                        <AlertDialog>
                          <AlertDialogTrigger asChild>
                            <Button
                              variant="outline"
                              size="sm"
                              className="text-destructive hover:bg-destructive hover:text-destructive-foreground border-destructive/30 h-8 gap-1.5 text-xs"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Нест кардани чат
                              <NewBadge since="2026-11-29T15:00:00Z" durationHours={24} />
                            </Button>
                          </AlertDialogTrigger>
                          <AlertDialogContent>
                            <AlertDialogHeader>
                              <AlertDialogTitle>Чат нест карда шавад?</AlertDialogTitle>
                              <AlertDialogDescription>
                                Ин амал чат ва тамоми паёмҳои «{active.display_name || `+${active.phone}`}»-ро пурра нест мекунад. Агар ин муштарӣ шартнома надошта бошад, худи лид низ аз CRM пок мешавад.
                              </AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                              <AlertDialogCancel>Бекор кардан</AlertDialogCancel>
                              <AlertDialogAction
                                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                                onClick={() => deleteChatMut.mutate({ chatId: active.id, alsoDeleteCustomer: true })}
                                disabled={deleteChatMut.isPending}
                              >
                                {deleteChatMut.isPending ? "Нест шуда истодааст..." : "Ҳа, нест кун"}
                              </AlertDialogAction>
                            </AlertDialogFooter>
                          </AlertDialogContent>
                        </AlertDialog>
                      )}
                    </div>
                    <div className="flex-1 overflow-y-auto p-3 space-y-2">
                      {messages.map((m: any) => (
                        <div
                          key={m.id}
                          className={`max-w-[75%] rounded-lg p-2 text-sm ${
                            m.direction === "outgoing"
                              ? "ml-auto bg-primary/10"
                              : "bg-muted"
                          }`}
                        >
                          {m.media_url && (
                            <a
                              href={m.media_url}
                              target="_blank"
                              rel="noreferrer"
                              className="flex items-center gap-1 text-xs underline mb-1"
                            >
                              <Paperclip className="h-3 w-3" />
                              Файл ({m.message_type})
                            </a>
                          )}
                          {m.body && <div className="whitespace-pre-wrap break-words">{m.body}</div>}
                          <div className="text-[10px] text-muted-foreground mt-1 flex gap-2">
                            <span>{fmtTime(m.sent_at)}</span>
                            {m.direction === "outgoing" && (
                              <span>{STATUS_LABEL[m.status] ?? m.status}</span>
                            )}
                          </div>
                          {m.error_text && (
                            <div className="text-[10px] text-destructive mt-1">{m.error_text}</div>
                          )}
                        </div>
                      ))}
                      <div ref={endRef} />
                    </div>
                    <div className="border-t border-border p-3 flex gap-2">
                      <Textarea
                        rows={2}
                        value={text}
                        onChange={(e) => setText(e.target.value)}
                        placeholder="Паём нависед..."
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && !e.shiftKey) {
                            e.preventDefault();
                            sendMut.mutate();
                          }
                        }}
                      />
                      <Button
                        onClick={() => sendMut.mutate()}
                        disabled={sendMut.isPending || !text.trim()}
                      >
                        <Send className="h-4 w-4" />
                      </Button>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}
        </TabsContent>

        <TabsContent value="settings" className="mt-4">
          <WhatsappSettings companyId={companyId} />
        </TabsContent>

        <TabsContent value="logs" className="mt-4">
          <WhatsappLogs companyId={companyId} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function WhatsappSettings({ companyId }: { companyId: string | null }) {
  const qc = useQueryClient();
  const [profileId, setProfileId] = useState("");
  const [apiToken, setApiToken] = useState("");
  const [label, setLabel] = useState("");
  const [phone, setPhone] = useState("");
  const [copied, setCopied] = useState(false);

  const { data: account } = useQuery({
    queryKey: ["wa-account", companyId],
    enabled: !!companyId,
    queryFn: async () => {
      const { data } = await supabase
        .from("whatsapp_accounts")
        .select("*")
        .eq("company_id", companyId!)
        .limit(1)
        .maybeSingle();
      return data;
    },
  });

  useEffect(() => {
    if (account) {
      setProfileId(account.profile_id ?? "");
      setApiToken((account as any)?.api_token ?? "");
      setLabel(account.label ?? "");
      setPhone(account.phone ?? "");
    }
  }, [account]);

  const save = useMutation({
    mutationFn: async () => {
      if (!companyId) throw new Error("Ширкат ёфт нашуд");
      if (!profileId.trim()) {
        if (!account) throw new Error("Profile ID лозим аст");
        const { error } = await supabase.from("whatsapp_accounts").delete().eq("id", account.id);
        if (error) throw error;
        return;
      }
      const payload = {
        company_id: companyId,
        profile_id: profileId.trim(),
        api_token: apiToken.trim() || null,
        label: label.trim() || null,
        phone: phone.trim() || null,
        enabled: true,
      };
      const { error } = account
        ? await withDeploymentSchema(supabase).from("whatsapp_accounts").update(payload).eq("id", account.id)
        : await withDeploymentSchema(supabase).from("whatsapp_accounts").insert(payload);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Танзимоти Wappi бомуваффақият нигоҳ дошта шуд");
      qc.invalidateQueries({ queryKey: ["wa-account", companyId] });
    },
    onError: (e: any) => toast.error(e.message),
  });

  const remove = useMutation({
    mutationFn: async () => {
      if (!account) return;
      const { error } = await supabase.from("whatsapp_accounts").delete().eq("id", account.id);
      if (error) throw error;
    },
    onSuccess: () => {
      setProfileId("");
      setApiToken("");
      setLabel("");
      setPhone("");
      qc.setQueryData(["wa-account", companyId], null);
      qc.invalidateQueries({ queryKey: ["wa-account", companyId] });
      toast.success("Маълумоти Wappi пурра тоза шуд");
    },
    onError: (e: any) => toast.error(e.message ?? "Тоза кардан ноком шуд"),
  });

  const backfillFn = useServerFn(backfillWhatsappAvatars);
  const backfill = useMutation({
    mutationFn: () => backfillFn({}),
    onSuccess: (r: any) => {
      toast.success(`Аксҳо нав шуданд: ${r.updated} аз ${r.total}`);
      qc.invalidateQueries({ queryKey: ["wa-chats"] });
    },
    onError: (e: any) => toast.error(e.message),
  });

  const [webhookUrl, setWebhookUrl] = useState("");
  useEffect(() => setWebhookUrl(wappiWebhookUrl(window.location.origin)), []);

  const handleCopyWebhook = () => {
    if (!webhookUrl) return;
    navigator.clipboard.writeText(webhookUrl);
    setCopied(true);
    toast.success("Webhook URL нусхабардорӣ шуд");
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="max-w-xl space-y-4">
      <div className="rounded-lg border border-primary/20 bg-primary/5 p-4 space-y-3">
        <div className="flex items-center gap-2 font-medium text-sm text-primary">
          <Link2 className="h-4 w-4" />
          Дастури пайвасткунӣ бо Wappi.pro:
        </div>
        <ol className="list-decimal list-inside text-xs space-y-1.5 text-muted-foreground">
          <li>
            Дар панели <b>Wappi.pro</b> дар рӯбарӯи <b>Webhook url</b> тугмаи таҳрирро (қалам) зер карда, ин суроғаро гузоред.
          </li>
          <li>
            <b>ID профиля</b> ва <b>Токен API</b>-ро аз панели Wappi нусха карда, дар майдонҳои зер сабт намоед.
          </li>
          <li>
            Ҳар касе ба рақами WhatsApp-и шумо нависад, ба таври худкор дар <b>Воронкаи фурӯш (Лиди нав)</b> ва ин саҳифа сабт мешавад!
          </li>
        </ol>
      </div>

      <div className="space-y-1.5">
        <Label className="text-xs font-semibold">1. Webhook URL барои Wappi (дар Wappi часпонед):</Label>
        <div className="flex gap-2">
          <Input readOnly value={webhookUrl} className="font-mono text-xs bg-muted/50 select-all" />
          <Button variant="outline" size="sm" onClick={handleCopyWebhook} className="gap-1 shrink-0">
            {copied ? <Check className="h-4 w-4 text-green-600" /> : <Copy className="h-4 w-4" />}
            {copied ? "Нусха шуд" : "Нусха"}
          </Button>
        </div>
      </div>

      <div className="space-y-1.5">
        <Label className="text-xs font-semibold">2. Wappi Profile ID (аз Wappi: «ID профиля») *</Label>
        <Input
          value={profileId}
          onChange={(e) => setProfileId(e.target.value)}
          placeholder="258d863b-b366-4c48-9a67-0e698380b27d"
          className="font-mono text-xs"
        />
      </div>

      <div className="space-y-1.5">
        <Label className="text-xs font-semibold">3. Wappi API Token (аз Wappi: «Токен API») *</Label>
        <Input
          type="text"
          value={apiToken}
          onChange={(e) => setApiToken(e.target.value)}
          placeholder="e5c524e4d61296a801306c0e6e656e866ca7710a"
          className="font-mono text-xs"
        />
        <p className="text-[11px] text-muted-foreground">
          Барои фиристодани ҷавобҳо ба мизоҷони WhatsApp аз дохили CRM ва гирифтани расми профил истифода мешавад.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label className="text-xs">Ном ё тамға (ихтиёрӣ)</Label>
          <Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="WhatsApp-и фурӯш" />
        </div>
        <div className="space-y-1.5">
          <Label className="text-xs">Рақами WhatsApp (ихтиёрӣ)</Label>
          <Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+992..." />
        </div>
      </div>

      <div className="flex flex-wrap gap-2 pt-2">
        <Button onClick={() => save.mutate()} disabled={save.isPending || remove.isPending}>
          Нигоҳ доштан
        </Button>
        {account && (
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="destructive" disabled={remove.isPending || save.isPending}>
                <Trash2 className="h-4 w-4" />
                Тоза кардани маълумот
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Маълумоти Wappi тоза шавад?</AlertDialogTitle>
                <AlertDialogDescription>
                  Profile ID, ном ва рақами WhatsApp пурра нест мешаванд. Чатҳои пешина боқӣ мемонанд.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Бекор кардан</AlertDialogCancel>
                <AlertDialogAction
                  className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                  onClick={() => remove.mutate()}
                >
                  Тоза кардан
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        )}
      </div>
      <div className="rounded-lg border border-border p-3 space-y-2">
        <div className="text-sm font-medium">Аксҳои профили лидҳо</div>
        <p className="text-xs text-muted-foreground">
          Аксҳои лидҳои кӯҳнаро аз WhatsApp боргирӣ карда, доимӣ нигоҳ медорад. Профили Wappi бояд
          пайваст (QR скан шуда) бошад.
        </p>
        <Button variant="outline" onClick={() => backfill.mutate()} disabled={backfill.isPending}>
          {backfill.isPending ? "Боргирӣ..." : "Аксҳоро нав кун"}
        </Button>
      </div>
    </div>
  );
}

function WhatsappLogs({ companyId }: { companyId: string | null }) {
  const { data: logs = [], error: logsError } = useQuery({
    queryKey: ["wa-logs", companyId],
    enabled: !!companyId,
    refetchInterval: 10000,
    queryFn: async () => {
      if (!companyId) return [];
      const { data, error } = await supabase
        .from("whatsapp_webhook_logs")
        .select("*").eq("company_id", companyId)
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      return data ?? [];
    },
  });

  if (logsError) return <div role="alert" className="text-destructive">Журнал бор нашуд: {logsError.message}</div>;
  if (logs.length === 0)
    return <EmptyState icon={ScrollText} title="Журнал холӣ" description="Ҳоло рӯйдоде сабт нашудааст" />;

  return (
    <div className="rounded-xl border border-border divide-y divide-border max-h-[70vh] overflow-y-auto">
      {logs.map((l: any) => (
        <div key={l.id} className="p-3 text-sm flex items-start gap-3">
          <Badge variant={l.level === "error" ? "destructive" : l.level === "warn" ? "secondary" : "outline"}>
            {l.event ?? l.level}
          </Badge>
          <div className="flex-1">
            <div>{l.message}</div>
            <div className="text-[10px] text-muted-foreground">{fmtTime(l.created_at)}</div>
          </div>
        </div>
      ))}
    </div>
  );
}
