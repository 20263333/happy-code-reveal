import { useEffect, useState } from "react";
import { Send, Save, RefreshCw } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useT } from "@/lib/i18n";
import {
  getMortgageTelegramSettings,
  saveMortgageTelegramSettings,
  testMortgageTelegram,
  sendPendingMortgageTelegram,
} from "@/lib/mortgage-telegram.functions";

export function MortgageTelegramTab() {
  const { tr } = useT();
  const qc = useQueryClient();
  const get = useServerFn(getMortgageTelegramSettings);
  const save = useServerFn(saveMortgageTelegramSettings);
  const test = useServerFn(testMortgageTelegram);
  const pending = useServerFn(sendPendingMortgageTelegram);

  const { data, error } = useQuery({ queryKey: ["mortgage-tg-settings"], queryFn: () => get() });

  const [token, setToken] = useState("");
  const [chatId, setChatId] = useState("");
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);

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

  return (
    <section className="rounded-2xl border border-border bg-card p-5 space-y-4">
      <h3 className="font-semibold text-base flex items-center gap-2">
        <Send className="h-5 w-5 text-primary" />
        Telegram — Ипотека {data?.companyName ? `• ${data.companyName}` : ""}
      </h3>

      {error && <p className="text-sm text-destructive">{error.message}</p>}

      <div className="space-y-2">
        <Label htmlFor="mortgage-token">
          Токени бот {data?.hasToken ? "(захира шудааст)" : ""}
        </Label>
        <Input
          id="mortgage-token"
          type="password"
          autoComplete="new-password"
          value={token}
          onChange={(e) => setToken(e.target.value)}
          placeholder={data?.hasToken ? "•••••••" : "123456:ABC…"}
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="mortgage-chat">ID-и гурӯҳ</Label>
        <Input
          id="mortgage-chat"
          value={chatId}
          onChange={(e) => setChatId(e.target.value)}
          placeholder="-100…"
        />
      </div>

      <div className="flex items-center gap-2 pt-1">
        <Switch id="mortgage-enabled" checked={enabled} onCheckedChange={setEnabled} />
        <Label htmlFor="mortgage-enabled">Фаъол</Label>
      </div>

      <div className="flex flex-wrap gap-2 pt-2">
        <Button
          disabled={busy || !data}
          onClick={() =>
            run(async () => {
              await save({ data: { bot_token: token || undefined, chat_id: chatId, enabled } });
              setToken("");
              await qc.invalidateQueries({ queryKey: ["mortgage-tg-settings"] });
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
          <Send className="h-4 w-4 mr-2" />
          Паёми санҷишӣ
        </Button>

        <Button
          disabled={busy || !data?.enabled}
          variant="outline"
          onClick={() =>
            run(async () => {
              let total = 0;
              for (let i = 0; i < 100; i++) {
                const result = await pending();
                total += result.sent;
                if (result.reason && result.reason !== "disabled") {
                  throw new Error(`${tr("Фиристода шуд")}: ${total}. ${result.reason}`);
                }
                if (result.sent === 0) break;
              }
              toast.success(`${tr("Фиристода шуд")}: ${total}`);
            })
          }
        >
          <RefreshCw className="h-4 w-4 mr-2" />
          Фиристодани навбат
        </Button>
      </div>
    </section>
  );
}
