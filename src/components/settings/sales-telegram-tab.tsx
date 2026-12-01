import { useEffect, useState } from "react";
import { Send, Save, RefreshCw, Search } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useT } from "@/lib/i18n";
import {
  getTelegramSettings,
  saveTelegramSettings,
  findTelegramChats,
  sendTelegramTest,
  getCompanyTelegramSales,
  notifySaleTelegram,
} from "@/lib/telegram.functions";

export function SalesTelegramTab() {
  const { tr } = useT();
  const qc = useQueryClient();
  const get = useServerFn(getTelegramSettings);
  const save = useServerFn(saveTelegramSettings);
  const test = useServerFn(sendTelegramTest);
  const findChats = useServerFn(findTelegramChats);
  const getSales = useServerFn(getCompanyTelegramSales);
  const notifySale = useServerFn(notifySaleTelegram);

  const { data, error } = useQuery({ queryKey: ["sales-tg-settings"], queryFn: () => get() });

  const [token, setToken] = useState("");
  const [chatId, setChatId] = useState("");
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);

  // Гурӯҳҳои ёфтшуда
  const [chatsOpen, setChatsOpen] = useState(false);
  const [foundChats, setFoundChats] = useState<{ id: string; title: string }[]>([]);

  useEffect(() => {
    if (data) {
      setChatId(data.chatId || "");
      setEnabled(data.enabled || false);
    }
  }, [data]);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    try {
      await action();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : tr("Хато"));
    } finally {
      setBusy(false);
    }
  }

  async function handleFindChats() {
    setBusy(true);
    try {
      const chats = await findChats();
      if (!chats || chats.length === 0) {
        toast.info("Ягон гурӯҳ ёфт нашуд. Аввал ботро ба гурӯҳ илова кунед ва дар гурӯҳ як паём нависед.");
        return;
      }
      if (chats.length === 1) {
        setChatId(chats[0].id);
        toast.success(`Гурӯҳ ёфт шуд: ${chats[0].title}`);
      } else {
        setFoundChats(chats);
        setChatsOpen(true);
      }
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : tr("Хато"));
    } finally {
      setBusy(false);
    }
  }

  async function handleSendAllSales() {
    setBusy(true);
    try {
      const res = await getSales();
      const sales = res?.sales ?? [];
      if (!sales.length) {
        toast.info("Ягон фурӯш ёфт нашуд");
        return;
      }
      let sent = 0;
      for (const s of sales) {
        const r: any = await notifySale({ data: { sale_id: s.id, event: "sold", force: true } });
        if (r?.ok) sent++;
        await new Promise((resolve) => setTimeout(resolve, 800));
      }
      toast.success(`Ҳамагӣ ${sent} аз ${sales.length} фурӯш фиристода шуд`);
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : tr("Хато"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-2xl border border-border bg-card p-5 space-y-4">
      <div className="space-y-1">
        <h3 className="font-semibold text-base flex items-center gap-2">
          <Send className="h-5 w-5 text-primary" />
          Telegram бот — паёми фурӯш {data?.companyName ? `• ${data.companyName}` : ""}
        </h3>
        <p className="text-xs text-muted-foreground leading-relaxed">
          Ҳар фурӯш ва бекоркунии фурӯш худкор ба гурӯҳи Telegram меравад. Ботро ба гурӯҳ илова кунед ва дар гурӯҳ як паём нависед, баъд «Ёфтани гурӯҳ»-ро пахш кунед.
        </p>
      </div>

      {error && <p className="text-sm text-destructive">{error.message}</p>}

      <div className="space-y-2">
        <Label htmlFor="sales-token">
          Токени бот {data?.hasToken ? "(захира шудааст)" : ""}
        </Label>
        <Input
          id="sales-token"
          type="password"
          autoComplete="new-password"
          value={token}
          onChange={(e) => setToken(e.target.value)}
          placeholder={data?.hasToken ? "••••••• (барои иваз нав ворид кунед)" : "123456:ABC…"}
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="sales-chat">ID-и гурӯҳ</Label>
        <div className="flex gap-2">
          <Input
            id="sales-chat"
            value={chatId}
            onChange={(e) => setChatId(e.target.value)}
            placeholder="-100…"
            className="flex-1"
          />
          <Button
            type="button"
            variant="outline"
            disabled={busy || !data?.hasToken}
            onClick={handleFindChats}
          >
            <Search className="h-4 w-4 mr-1.5" />
            Ёфтани гурӯҳ
          </Button>
        </div>
      </div>

      <div className="flex items-center gap-2 pt-1">
        <Switch id="sales-enabled" checked={enabled} onCheckedChange={setEnabled} />
        <Label htmlFor="sales-enabled">Фаъол</Label>
      </div>

      <div className="flex flex-wrap gap-2 pt-2">
        <Button
          disabled={busy || !data}
          onClick={() =>
            run(async () => {
              await save({ data: { bot_token: token || undefined, chat_id: chatId, enabled } });
              setToken("");
              await qc.invalidateQueries({ queryKey: ["sales-tg-settings"] });
              toast.success(tr("Захира шуд"));
            })
          }
        >
          <Save className="h-4 w-4 mr-2" />
          Захира
        </Button>

        <Button
          disabled={busy || !data?.hasToken || !chatId}
          variant="outline"
          onClick={() =>
            run(async () => {
              await test();
              toast.success("Паёми санҷишӣ фиристода шуд");
            })
          }
        >
          Паёми санҷишӣ
        </Button>

        <Button
          disabled={busy || !data?.enabled || !chatId}
          variant="outline"
          onClick={handleSendAllSales}
        >
          Фиристодани ҳамаи фурӯшҳо
        </Button>
      </div>

      {/* Равзанаи интихоби гурӯҳ */}
      <Dialog open={chatsOpen} onOpenChange={setChatsOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Интихоби гурӯҳи Telegram</DialogTitle>
          </DialogHeader>
          <div className="space-y-2 max-h-60 overflow-y-auto">
            {foundChats.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  setChatId(c.id);
                  setChatsOpen(false);
                  toast.success(`Гурӯҳ интихоб шуд: ${c.title}`);
                }}
                className="w-full text-left p-3 rounded-lg border border-border/70 hover:bg-muted/60 transition-colors flex justify-between items-center"
              >
                <span className="font-medium text-sm">{c.title}</span>
                <span className="text-xs text-muted-foreground">{c.id}</span>
              </button>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}
