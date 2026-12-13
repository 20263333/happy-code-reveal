import { useEffect, useState } from "react";
import { Moon, Sun, Languages, Coins, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem, DropdownMenuSub, DropdownMenuSubTrigger, DropdownMenuSubContent, DropdownMenuRadioGroup, DropdownMenuRadioItem } from "@/components/ui/dropdown-menu";
import { useT, type Lang } from "@/lib/i18n";
import { usePrefs, CURRENCY_LABEL, type Currency } from "@/lib/preferences";
import { NotificationsBell } from "@/components/notifications-bell";
import { FundingBell } from "@/components/funding-bell";
import { AiAssistantButton, AiAssistantGreeting } from "@/components/ai-assistant";
import { useAuth } from "@/hooks/use-auth";
import { supabase } from "@/integrations/supabase/client";
import { lockNow } from "@/lib/pin";

export function TopbarControls({ showAi }: { showAi?: boolean }) {
  const { tr } = useT();
  const { user } = useAuth();
  const [hasPin, setHasPin] = useState(false);

  useEffect(() => {
    if (!user) { setHasPin(false); return; }
    (supabase as any).from("profiles").select("pin_hash").eq("id", user.id).maybeSingle()
      .then(({ data }: any) => setHasPin(!!data?.pin_hash));
  }, [user]);

  return (
    <div className="flex items-center gap-1">
      <AiAssistantGreeting />
      <AiAssistantButton show={showAi} />
      {hasPin && (
        <Button variant="ghost" size="icon" onClick={() => lockNow()} title={tr("Заблокировать приложение")}>
          <Lock className="h-4 w-4" />
        </Button>
      )}
      <NotificationsBell />
      <FundingBell />
    </div>
  );
}

export function ProfilePreferences() {
  const { lang, setLang, t } = useT();
  const { theme, toggleTheme, currency, setCurrency } = usePrefs();
  return (
    <>
      <DropdownMenuSub>
        <DropdownMenuSubTrigger><Languages />{t("common.language")}<span className="ml-auto text-xs uppercase text-muted-foreground">{lang}</span></DropdownMenuSubTrigger>
        <DropdownMenuSubContent>
          <DropdownMenuRadioGroup value={lang} onValueChange={(v) => setLang(v as Lang)}>
            <DropdownMenuRadioItem value="ru">Русский</DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="tg">Тоҷикӣ</DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="en">English</DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
        </DropdownMenuSubContent>
      </DropdownMenuSub>
      <DropdownMenuSub>
        <DropdownMenuSubTrigger><Coins />{t("common.currency")}<span className="ml-auto text-xs text-muted-foreground">{currency}</span></DropdownMenuSubTrigger>
        <DropdownMenuSubContent>
          <DropdownMenuRadioGroup value={currency} onValueChange={(v) => setCurrency(v as Currency)}>
            {(Object.keys(CURRENCY_LABEL) as Currency[]).map((c) => (
              <DropdownMenuRadioItem key={c} value={c}>{CURRENCY_LABEL[c]}</DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuSubContent>
      </DropdownMenuSub>
      <DropdownMenuItem onClick={toggleTheme}>
        {theme === "dark" ? <Sun /> : <Moon />}
        {theme === "dark" ? t("common.theme.light") : t("common.theme.dark")}
      </DropdownMenuItem>
    </>
  );
}
