import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Volume2, X } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { getAiWelcome } from "@/lib/ai-welcome.functions";
import { claimWelcome, welcomeKey } from "@/lib/ai-welcome";
import { Button } from "@/components/ui/button";

type Welcome = Awaited<ReturnType<typeof getAiWelcome>>;

export function AiWelcome({ onSpeaking }: { onSpeaking: (speaking: boolean) => void }) {
  const { user, loading, profileLoaded } = useAuth();
  const getWelcome = useServerFn(getAiWelcome);
  const request = useRef<{ key: string; promise: Promise<Welcome> } | null>(null);
  const delivered = useRef<string | null>(null);
  const [readyKey, setReadyKey] = useState<string | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const [greeting, setGreeting] = useState<Welcome>(null);
  const [blocked, setBlocked] = useState(false);
  const [visible, setVisible] = useState(false);
  const key = user ? welcomeKey(user.id, user.last_sign_in_at) : null;

  useEffect(() => {
    if (key && !loading && profileLoaded) setReadyKey(key);
  }, [key, loading, profileLoaded]);
  const playbackKey = key === readyKey ? key : null;
  useEffect(() => {
    if (!playbackKey || delivered.current === playbackKey) return;
    const key = playbackKey;
    if (request.current?.key !== key) {
      try {
        if (!claimWelcome(window.sessionStorage, key)) return;
      } catch {
        // No browser storage: still deduplicate within this mounted session.
      }
      request.current = { key, promise: getWelcome() };
    }
    let active = true;
    let player: HTMLAudioElement | null = null;
    let url: string | null = null;
    let hideTimer: ReturnType<typeof setTimeout> | undefined;
    void request.current.promise.then(async (result) => {
      if (!active || !result) return;
      if (delivered.current === key) return;
      delivered.current = key;
      setGreeting(result);
      setVisible(true);
      if (!result.base64) {
        hideTimer = setTimeout(() => setVisible(false), 7000);
        return;
      }
      const bytes = Uint8Array.from(atob(result.base64), c => c.charCodeAt(0));
      url = URL.createObjectURL(new Blob([bytes], { type: result.mime }));
      player = new Audio(url);
      audio.current = player;
      player.onplaying = () => { if (active) { onSpeaking(true); setBlocked(false); } };
      player.onended = () => {
        if (active) { onSpeaking(false); setVisible(false); }
      };
      player.onerror = () => {
        if (active) { onSpeaking(false); setBlocked(false); setVisible(false); }
      };
      try { await player.play(); }
      catch { if (active) setBlocked(true); }
    }).catch(() => { /* Welcome failures never interrupt the app. */ });
    return () => {
      active = false;
      clearTimeout(hideTimer);
      player?.pause();
      if (audio.current === player) audio.current = null;
      if (url) URL.revokeObjectURL(url);
      onSpeaking(false);
    };
  }, [playbackKey, getWelcome, onSpeaking]);

  if (!visible || !greeting) return null;
  return (
    <div data-testid="ai-welcome" className="fixed bottom-4 right-4 z-50 max-w-[calc(100vw-2rem)] rounded-2xl border border-border bg-card p-4 text-card-foreground shadow-xl">
      <div className="flex items-center gap-3">
        <span className="text-sm font-medium" translate="no">{greeting.text}</span>
        {blocked && <Button size="icon-sm" variant="ghost" aria-label="Шунидани салом" onClick={() => {
          void audio.current?.play().catch(() => setBlocked(true));
        }}><Volume2 /></Button>}
        <Button size="icon-sm" variant="ghost" aria-label="Пӯшидани салом" onClick={() => {
          audio.current?.pause(); onSpeaking(false); setVisible(false);
        }}><X /></Button>
      </div>
      {greeting.base64 && <p className="mt-1 text-[10px] text-muted-foreground" translate="no">Powered by ElevenLabs</p>}
    </div>
  );
}