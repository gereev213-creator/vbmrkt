const MAX_AUTH_AGE_SECONDS = 60 * 60 * 24;
const encoder = new TextEncoder();

async function hmacSha256(key, data) {
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    key,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return new Uint8Array(await crypto.subtle.sign("HMAC", cryptoKey, data));
}

const toHex = (bytes) => [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");

function constantTimeEqual(left, right) {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return difference === 0;
}

export async function verifyTelegramInitData(initData, botToken, nowSeconds = Math.floor(Date.now() / 1000)) {
  if (typeof initData !== "string" || !initData || typeof botToken !== "string" || !botToken) {
    throw new Error("Telegram authorization data is missing");
  }

  const params = new URLSearchParams(initData);
  const keys = [...params.keys()];
  if (new Set(keys).size !== keys.length) {
    throw new Error("Telegram authorization data contains duplicate fields");
  }
  const suppliedHash = params.get("hash");
  if (!suppliedHash || !/^[a-f0-9]{64}$/i.test(suppliedHash)) {
    throw new Error("Telegram authorization hash is invalid");
  }

  const dataCheckString = [...params.entries()]
    .filter(([key]) => key !== "hash" && key !== "signature")
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");
  const secretKey = await hmacSha256(encoder.encode("WebAppData"), encoder.encode(botToken));
  const expectedHash = toHex(await hmacSha256(secretKey, encoder.encode(dataCheckString)));

  if (!constantTimeEqual(suppliedHash.toLowerCase(), expectedHash)) {
    throw new Error("Telegram authorization hash does not match");
  }

  const authDate = Number(params.get("auth_date"));
  if (!Number.isSafeInteger(authDate) || authDate > nowSeconds + 30 || nowSeconds - authDate > MAX_AUTH_AGE_SECONDS) {
    throw new Error("Telegram authorization data has expired");
  }

  let user;
  try {
    user = JSON.parse(params.get("user") ?? "");
  } catch {
    throw new Error("Telegram user data is invalid");
  }

  if (!Number.isSafeInteger(user?.id) || user.id <= 0 || typeof user.first_name !== "string") {
    throw new Error("Telegram user ID is invalid");
  }

  return {
    id: user.id,
    username: typeof user.username === "string" ? user.username.slice(0, 64) : null,
    first_name: user.first_name.slice(0, 64),
    last_name: typeof user.last_name === "string" ? user.last_name.slice(0, 64) : null,
    photo_url: typeof user.photo_url === "string" ? user.photo_url.slice(0, 2048) : null,
  };
}

const cleanText = (value, fallback) => {
  if (typeof value !== "string") return fallback;
  const cleaned = value.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 120);
  return cleaned || fallback;
};

export function buildNotificationMessage(event, payload = {}) {
  const title = cleanText(payload.title, "ваш проект");

  switch (event) {
    case "project_published":
      return `✅ Проект «${title}» опубликован.`;
    case "boost_activated":
      return `🚀 Буст проекта «${title}» активирован.`;
    case "purchase_completed":
      return `🛍 Покупка проекта «${title}» оформлена.`;
    case "draft_saved":
      return `📝 Черновик «${title}» сохранён.`;
    case "favorite_added":
      return `🔖 Проект «${title}» добавлен в избранное.`;
    case "favorite_removed":
      return `🔖 Проект «${title}» убран из избранного.`;
    case "like_added":
      return `💜 Вы поставили лайк проекту «${title}».`;
    case "like_removed":
      return `💜 Вы убрали лайк с проекта «${title}».`;
    case "comment_added":
      return `💬 Ваш комментарий к проекту «${title}» опубликован.`;
    case "comment_liked":
      return `💜 Вам понравился комментарий к проекту «${title}».`;
    case "comment_unliked":
      return `💜 Вы убрали лайк с комментария к проекту «${title}».`;
    case "withdrawal_requested": {
      const amount = Number(payload.amount);
      if (!Number.isSafeInteger(amount) || amount <= 0 || amount > 1_000_000_000) {
        throw new Error("Withdrawal amount is invalid");
      }
      return `💸 Заявка на вывод ${new Intl.NumberFormat("ru-RU").format(amount)} ₽ создана.`;
    }
    default:
      throw new Error("Notification event is unsupported");
  }
}
