// After the server is updated, a page opened before the update may ask for a
// file that only the earlier version had. Instead of showing an error, the page
// reloads itself once to pick up the new version; the sign-in stays untouched.

const KEY = "binosoz:stale-build-reload";
export const STALE_RELOAD_COOLDOWN_MS = 60_000;

/** True when a reload is allowed: at most one per cooldown, so a real outage cannot loop. */
export function mayReloadForStaleBuild(lastReloadAt: number | null, now: number): boolean {
  if (lastReloadAt === null || !Number.isFinite(lastReloadAt)) return true;
  return now - lastReloadAt > STALE_RELOAD_COOLDOWN_MS;
}

export function watchForStaleBuild() {
  if (typeof window === "undefined") return () => {};
  const onPreloadError = (event: Event) => {
    let last: number | null = null;
    try {
      const raw = window.sessionStorage.getItem(KEY);
      last = raw === null ? null : Number(raw);
    } catch {
      return;
    }
    const now = Date.now();
    if (!mayReloadForStaleBuild(last, now)) return;
    try {
      window.sessionStorage.setItem(KEY, String(now));
    } catch {
      return;
    }
    event.preventDefault();
    window.location.reload();
  };
  window.addEventListener("vite:preloadError", onPreloadError);
  return () => window.removeEventListener("vite:preloadError", onPreloadError);
}
