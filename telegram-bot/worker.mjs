import { buildNotificationMessage, verifyTelegramInitData } from "./telegram-auth.mjs";

const MAX_BODY_BYTES = 16 * 1024;
const WEBHOOK_PATH = "/telegram/webhook";

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function jsonResponse(status, body, headers = {}) {
  return new Response(body, {
    status,
    headers: { "content-type": "text/plain; charset=utf-8", ...headers },
  });
}

function corsHeaders(request, env) {
  let appOrigin;
  try {
    appOrigin = new URL(env.WEB_APP_URL).origin;
  } catch {
    return null;
  }

  if (request.headers.get("Origin") !== appOrigin) return null;
  return {
    "access-control-allow-origin": appOrigin,
    "access-control-allow-methods": "POST, OPTIONS",
    "access-control-allow-headers": "content-type",
    vary: "Origin",
  };
}

async function readJson(request) {
  const reader = request.body?.getReader();
  if (!reader) throw new HttpError(400, "Request body is required");

  const chunks = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY_BYTES) {
      await reader.cancel();
      throw new HttpError(413, "Request body is too large");
    }
    chunks.push(value);
  }

  const bodyBytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bodyBytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  const body = JSON.parse(new TextDecoder().decode(bodyBytes));
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new HttpError(400, "Request body must be a JSON object");
  }
  return body;
}

async function telegram(env, method, payload) {
  if (!env.TELEGRAM_BOT_TOKEN) throw new Error("TELEGRAM_BOT_TOKEN is not configured");
  const response = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result?.ok) {
    throw new Error(`Telegram ${method} failed: ${result?.description ?? response.statusText}`);
  }
  return result.result;
}

const appButton = (url) => ({
  inline_keyboard: [[{ text: "Открыть VibeMarket", web_app: { url } }]],
});

async function sendMessage(env, chatId, text) {
  return telegram(env, "sendMessage", {
    chat_id: chatId,
    text,
    reply_markup: appButton(env.WEB_APP_URL),
  });
}

async function configureBot(env, workerUrl) {
  const webhookSecret = env.TELEGRAM_WEBHOOK_SECRET;
  if (!webhookSecret || !/^[A-Za-z0-9_-]{1,256}$/.test(webhookSecret)) {
    throw new Error("TELEGRAM_WEBHOOK_SECRET is not configured correctly");
  }

  await telegram(env, "setMyCommands", {
    commands: [
      { command: "start", description: "Приветствие и меню приложения" },
      { command: "app", description: "Открыть VibeMarket" },
      { command: "help", description: "Помощь по командам" },
      { command: "notifications", description: "Какие уведомления приходят" },
    ],
  });
  await telegram(env, "setChatMenuButton", {
    menu_button: {
      type: "web_app",
      text: "Открыть VibeMarket",
      web_app: { url: env.WEB_APP_URL },
    },
  });
  await telegram(env, "setWebhook", {
    url: new URL(WEBHOOK_PATH, workerUrl).toString(),
    secret_token: webhookSecret,
    allowed_updates: ["message"],
  });
}

async function handleUpdate(update, env) {
  const message = update.message;
  if (!message?.chat?.id || typeof message.text !== "string") return;

  const command = message.text.trim().split(/\s+/, 1)[0].split("@", 1)[0].toLowerCase();
  switch (command) {
    case "/start":
      await sendMessage(
        env,
        message.chat.id,
        "Привет! Я бот VibeMarket. Здесь будут приходить уведомления о действиях в приложении: публикации проекта, бусте, покупках и других событиях.",
      );
      break;
    case "/app":
      await sendMessage(env, message.chat.id, "Открой VibeMarket по кнопке ниже.");
      break;
    case "/help":
      await sendMessage(
        env,
        message.chat.id,
        "Команды VibeMarket:\n/start — приветствие и меню приложения\n/app — открыть приложение\n/notifications — какие уведомления приходят",
      );
      break;
    case "/notifications":
      await sendMessage(
        env,
        message.chat.id,
        "Уведомления приходят сюда, когда вы совершаете действия в VibeMarket Mini App. Для получения уведомлений сначала нажмите /start и откройте приложение через кнопку бота.",
      );
      break;
    default:
      await sendMessage(env, message.chat.id, "Используйте /help, чтобы посмотреть команды.");
  }
}

async function handleNotification(request, env) {
  const headers = corsHeaders(request, env);
  if (!headers) return jsonResponse(403, "Origin is not allowed");
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (request.method !== "POST") return jsonResponse(405, "Method not allowed", headers);

  try {
    const body = await readJson(request);
    let user;
    try {
      user = await verifyTelegramInitData(body.initData, env.TELEGRAM_BOT_TOKEN);
    } catch {
      throw new HttpError(401, "Telegram authorization failed");
    }

    let text;
    try {
      text = buildNotificationMessage(body.event, body);
    } catch (error) {
      throw new HttpError(400, error instanceof Error ? error.message : "Notification is invalid");
    }

    await sendMessage(env, user.id, text);
    return new Response(null, { status: 204, headers });
  } catch (error) {
    const status = error instanceof HttpError ? error.status : error instanceof SyntaxError ? 400 : 502;
    const message = status === 502
      ? "Telegram notification could not be delivered"
      : error instanceof Error ? error.message : "Request failed";
    console.error("Notification request failed:", error instanceof Error ? error.message : "Unknown error");
    return jsonResponse(status, message, headers);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/health" && request.method === "GET") {
      return new Response("ok");
    }

    if (url.pathname === "/api/notify") {
      return handleNotification(request, env);
    }

    if (url.pathname === "/setup" && request.method === "POST") {
      if (
        !env.TELEGRAM_WEBHOOK_SECRET ||
        request.headers.get("x-setup-secret") !== env.TELEGRAM_WEBHOOK_SECRET
      ) {
        return jsonResponse(403, "Invalid setup secret");
      }
      try {
        await configureBot(env, url.origin);
        return jsonResponse(200, "Telegram bot configured");
      } catch (error) {
        console.error("Telegram setup failed:", error instanceof Error ? error.message : "Unknown error");
        return jsonResponse(502, "Telegram bot setup failed");
      }
    }

    if (url.pathname === WEBHOOK_PATH && request.method === "POST") {
      if (request.headers.get("x-telegram-bot-api-secret-token") !== env.TELEGRAM_WEBHOOK_SECRET) {
        return jsonResponse(403, "Invalid Telegram webhook secret");
      }
      try {
        await handleUpdate(await readJson(request), env);
        return jsonResponse(200, "ok");
      } catch (error) {
        console.error("Telegram update failed:", error instanceof Error ? error.message : "Unknown error");
        return jsonResponse(500, "Telegram update failed");
      }
    }

    return jsonResponse(404, "Not found");
  },
};
