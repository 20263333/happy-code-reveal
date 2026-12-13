export type WelcomeGender = "female" | "male";

export const WELCOME_VOICES = {
  female: "OZ0L6eISlOejga3XjDFt", // Talia: warm and soft.
  male: "gOupLcAkjEnguROwi4oS", // Darian: warm storyteller.
} as const;

// The owner rejected the previous voice. Keep new candidates silent until heard and approved.
export const WELCOME_VOICES_APPROVED = false;

export function welcomeVoice(gender: string | null | undefined) {
  return gender === "female" || gender === "male" ? WELCOME_VOICES[gender] : null;
}

export function canSetWelcomeGender(isOwner: boolean, companyId: string | null, targetCompanyId: string | null) {
  return isOwner && !!companyId && companyId === targetCompanyId;
}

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