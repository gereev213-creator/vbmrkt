export type TelegramEvent =
  | "project_published"
  | "boost_activated"
  | "purchase_completed"
  | "draft_saved"
  | "favorite_added"
  | "favorite_removed"
  | "like_added"
  | "like_removed"
  | "comment_added"
  | "comment_liked"
  | "comment_unliked"
  | "withdrawal_requested";

type TelegramEventData = { title?: string; amount?: number };

const apiUrl = import.meta.env.VITE_TELEGRAM_API_URL?.replace(/\/+$/, "");

export function getTelegramInitData() {
  const initData = window.Telegram?.WebApp?.initData;
  if (initData) return initData;

  const url = new URL(window.location.href);
  const hashParams = new URLSearchParams(url.hash.slice(1));
  return url.searchParams.get("tgWebAppData") ?? hashParams.get("tgWebAppData") ?? "";
}

export function initializeTelegramMiniApp() {
  window.Telegram?.WebApp?.ready();
  window.Telegram?.WebApp?.expand();
}

export async function notifyTelegram(event: TelegramEvent, data: TelegramEventData = {}) {
  const initData = getTelegramInitData();
  if (!initData) return;
  if (!apiUrl) throw new Error("Telegram notification service is not configured");

  const response = await fetch(`${apiUrl}/api/notify`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ initData, event, ...data }),
  });
  if (!response.ok) {
    throw new Error(response.status === 429
      ? "Too many Telegram notifications"
      : "Telegram notification could not be delivered");
  }
}
