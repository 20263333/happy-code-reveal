export function welcomeText(fullname: string | null | undefined): string | null {
  // Read only the stored name; never pronounce an email or invent a name.
  const name = fullname?.replace(/[^\p{L}\p{M}\s'’\-]/gu, "").trim().split(/\s+/)[0];
  return name ? `Хуш омадед, ${name.slice(0, 60)}!` : null;
}

export function welcomeKey(userId: string, signedInAt: string | undefined): string {
  return `bino-ai-welcome:${userId}:${signedInAt ?? "current-session"}`;
}

export function claimWelcome(storage: Pick<Storage, "getItem" | "setItem">, key: string): boolean {
  if (storage.getItem(key)) return false;
  storage.setItem(key, "1");
  return true;
}