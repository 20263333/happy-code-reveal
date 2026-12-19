import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { Pause, Play, Snowflake } from "lucide-react";
import { newYearProgress } from "@/lib/new-year";
import { useT } from "@/lib/i18n";

export function NewYearDecoration({ children }: { children: (badge: ReactNode) => ReactNode }) {
  const { lang } = useT();
  const [progress, setProgress] = useState(0);
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    setProgress(newYearProgress(Date.now()));
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    setPlaying(!preference.matches);
    const change = () => setPlaying(!preference.matches);
    preference.addEventListener("change", change);
    return () => preference.removeEventListener("change", change);
  }, []);
  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => setProgress(newYearProgress(Date.now())), 1000);
    return () => window.clearInterval(id);
  }, [playing]);
  const label = lang === "ru" ? (playing ? "Остановить снег" : "Включить снег")
    : lang === "en" ? (playing ? "Pause snow" : "Play snow")
    : (playing ? "Қатъи барф" : "Ҳаракати барф");
  const badge = (
    <div className="new-year-badge" data-testid="new-year-badge" role="img" aria-label={progress >= 1 ? "2027" : "2026 → 2027"} title="2026 → 2027 · Тоҷикистон (UTC+5)">
      <span aria-hidden="true">202</span>
      <span className="new-year-digit-window" aria-hidden="true">
        <span className="new-year-digits" style={{ transform: `translateY(${-progress * 0.85}em)` }}><span style={{ opacity: progress >= 1 ? 0 : 1 }}>6</span><span>7</span></span>
      </span>
    </div>
  );
  return <>
    <div className="new-year-snow" data-testid="new-year-snow" data-playing={playing} aria-hidden="true">
      {Array.from({ length: 24 }, (_, i) => <span key={i} className="new-year-flake" style={{
        left: `${(i * 37 + 7) % 100}%`, "--fall-duration": `${12 + i % 9}s`,
        "--fall-delay": `${-((i * 7) % 21)}s`, "--flake-size": `${10 + i % 4 * 4}px`,
        "--flake-drift": `${(i % 2 ? 1 : -1) * (24 + i % 5 * 10)}px`,
      } as CSSProperties}><Snowflake /></span>)}
    </div>
    {children(badge)}
    <button type="button" className="new-year-pause" onClick={() => setPlaying((value) => !value)} aria-label={label} title={label}>
      <Snowflake className="h-3.5 w-3.5" />{playing ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
    </button>
  </>;
}
