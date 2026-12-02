import { playDing } from "@/lib/notify-sound";

export type DeviceNotificationPayload = {
  title: string;
  body: string;
  icon?: string;
  url?: string;
  tag?: string;
};

/** Бақайдгирии Service Worker барои дастгирии огоҳиномаҳо дар экрани телефон ва браузер */
export async function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) {
    return null;
  }
  try {
    const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
    return reg;
  } catch (err) {
    console.warn("ServiceWorker registration failed:", err);
    return null;
  }
}

/** Санҷиши вазъи иҷозати огоҳиномаҳо */
export function getNotificationPermission(): NotificationPermission | "unsupported" {
  if (typeof window === "undefined" || !("Notification" in window)) {
    return "unsupported";
  }
  return Notification.permission;
}

/** Дархости иҷозат аз корбар барои фиристодани огоҳинома ба экрани телефон */
export async function requestNotificationPermission(): Promise<boolean> {
  if (typeof window === "undefined" || !("Notification" in window)) {
    return false;
  }
  try {
    // Аввал service worker-ро фаъол мекунем
    await registerServiceWorker();
    const perm = await Notification.requestPermission();
    return perm === "granted";
  } catch (err) {
    console.error("requestNotificationPermission error:", err);
    return false;
  }
}

/** Фиристодани огоҳинома ба экрани телефон ва садои зангӯла */
export async function sendLeadDeviceNotification(payload: DeviceNotificationPayload): Promise<boolean> {
  // 1. Садои омадани лид
  try {
    playDing(0.65);
  } catch {
    /* ignore sound failure */
  }

  if (typeof window === "undefined" || !("Notification" in window)) {
    return false;
  }

  if (Notification.permission !== "granted") {
    return false;
  }

  const title = payload.title || "Лиди нав — Binosoz.tj";
  const options: NotificationOptions & { vibrate: number[] } = {
    body: payload.body,
    icon: payload.icon || "/icon-192.png",
    badge: "/icon-192.png",
    vibrate: [200, 100, 200],
    tag: payload.tag || "lead-" + Date.now(),
    data: { url: payload.url || "/crm-funnel" },
  };

  try {
    // 2. Кӯшиши фиристодан тавассути ServiceWorker (барои телефонҳо ва экранҳои хомӯш)
    if ("serviceWorker" in navigator) {
      const reg = await navigator.serviceWorker.ready.catch(() => null);
      if (reg && reg.showNotification) {
        await reg.showNotification(title, options);
        return true;
      }
    }

    // 3. Ҳамчун fallback бо истифодаи Web Notification API
    new Notification(title, options);
    return true;
  } catch (err) {
    console.warn("Device notification error:", err);
    return false;
  }
}
