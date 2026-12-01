export const TELEGRAM_ACCESS_ERROR = "Бот ба ин гурӯҳ дастрасӣ надорад ё иҷозати фиристодани паём маҳдуд шудааст.";

export function isTelegramAccessError(err: string) {
  return /forbidden|not a member|kicked|access|chat not found|bot was blocked/i.test(err);
}

export function telegramErrorMessage(status: number, desc: string) {
  if (status === 401) return "Токени бот нодуруст аст (Unauthorized)";
  if (status === 400 && desc && desc.includes("chat not found")) return "Гурӯҳ ёфта нашуд. Ботро ба гурӯҳ илова кунед";
  if (status === 403) return TELEGRAM_ACCESS_ERROR;
  return desc || `Хатои Telegram (${status})`;
}
