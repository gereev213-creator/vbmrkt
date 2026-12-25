import { createServer } from "node:http";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildNotificationMessage, verifyTelegramInitData } from "./telegram-auth.mjs";

const {
  TELEGRAM_BOT_TOKEN: botToken,
  TELEGRAM_WEBHOOK_SECRET: webhookSecret,
  WEB_APP_URL: webAppUrl,
  RENDER_EXTERNAL_URL: renderUrl,
  PUBLIC_URL: localPublicUrl,
} = process.env;
const port = Number(process.env.PORT ?? 3000);
const publicUrl = renderUrl ?? localPublicUrl;
const maxBodyBytes = 16 * 1024;
const notificationsPerHour = 30;
const recentNotifications = new Map();

if (!botToken || !webhookSecret || !webAppUrl || !publicUrl) {
  throw new Error("Set TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET, WEB_APP_URL, and the public service URL.");
}
if (!/^https:\/\//i.test(webAppUrl) || !/^https:\/\//i.test(publicUrl)) {
  throw new Error("WEB_APP_URL and the public service URL must use HTTPS.");
}
if (!/^[A-Za-z0-9_-]{1,256}$/.test(webhookSecret)) {
  throw new Error("TELEGRAM_WEBHOOK_SECRET must contain 1-256 letters, numbers, underscores, or hyphens.");
}

const appOrigin = new URL(webAppUrl).origin;
const webhookPath = "/telegram/webhook";
const telegramApiUrl = `https://api.telegram.org/bot${botToken}`;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function telegram(method, payload) {
  const response = await fetch(`${telegramApiUrl}/${method}`, {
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

const appButton = () => ({
  inline_keyboard: [[{ text: "Открыть VibeMarket", web_app: { url: webAppUrl } }]],
});

async function sendMessage(chatId, text, replyMarkup) {
  return telegram("sendMessage", {
    chat_id: chatId,
    text,
    ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
  });
}

async function handleUpdate(update) {
  const message = update.message;
  if (!message?.chat?.id || typeof message.text !== "string") return;

  const command = message.text.trim().split(/\s+/, 1)[0].split("@", 1)[0].toLowerCase();
  switch (command) {
    case "/start":
      await sendMessage(
        message.chat.id,
        "Привет! Я бот VibeMarket. Здесь будут приходить уведомления о действиях в приложении: публикации проекта, бусте, покупках и других событиях.",
        appButton(),
      );
      break;
    case "/app":
      await sendMessage(message.chat.id, "Открой VibeMarket по кнопке ниже.", appButton());
      break;
    case "/help":
      await sendMessage(
        message.chat.id,
        "Команды VibeMarket:\n/start — приветствие и меню приложения\n/app — открыть приложение\n/notifications — какие уведомления приходят",
        appButton(),
      );
      break;
    case "/notifications":
      await sendMessage(
        message.chat.id,
        "Уведомления приходят сюда, когда вы совершаете действия в VibeMarket Mini App. Для получения уведомлений сначала нажмите /start и откройте приложение через кнопку бота.",
        appButton(),
      );
      break;
    default:
      await sendMessage(message.chat.id, "Используйте /help, чтобы посмотреть команды.", appButton());
  }
}

async function readJson(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > maxBodyBytes) throw new Error("Request body is too large");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

function setCorsHeaders(request, response) {
  if (request.headers.origin !== appOrigin) return false;
  response.setHeader("access-control-allow-origin", appOrigin);
  response.setHeader("access-control-allow-methods", "POST, OPTIONS");
  response.setHeader("access-control-allow-headers", "content-type");
  response.setHeader("vary", "Origin");
  return true;
}

function consumeNotificationQuota(userId) {
  const now = Date.now();
  const recent = (recentNotifications.get(userId) ?? []).filter((time) => now - time < 60 * 60 * 1000);
  if (recent.length >= notificationsPerHour) return false;
  recent.push(now);
  recentNotifications.set(userId, recent);
  return true;
}

function respond(response, status, body = "") {
  response.writeHead(status, { "content-type": "text/plain; charset=utf-8" });
  response.end(body);
}

const server = createServer(async (request, response) => {
  const url = new URL(request.url ?? "/", publicUrl);

  if (url.pathname === "/health" && request.method === "GET") {
    respond(response, 200, "ok");
    return;
  }

  if (url.pathname === "/api/notify") {
    if (!setCorsHeaders(request, response)) {
      respond(response, 403, "Origin is not allowed");
      return;
    }
    if (request.method === "OPTIONS") {
      response.writeHead(204);
      response.end();
      return;
    }
    if (request.method !== "POST") {
      respond(response, 405, "Method not allowed");
      return;
    }

    try {
      const body = await readJson(request);
      if (!body || typeof body !== "object" || Array.isArray(body)) {
        throw new HttpError(400, "Request body must be a JSON object");
      }

      let user;
      try {
        user = verifyTelegramInitData(body.initData, botToken);
      } catch {
        throw new HttpError(401, "Telegram authorization failed");
      }

      let text;
      try {
        text = buildNotificationMessage(body.event, body);
      } catch (error) {
        throw new HttpError(400, error instanceof Error ? error.message : "Notification is invalid");
      }

      if (!consumeNotificationQuota(user.id)) {
        respond(response, 429, "Notification rate limit reached");
        return;
      }
      await sendMessage(user.id, text, appButton());
      respond(response, 204);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Notification request failed";
      const status = error instanceof HttpError ? error.status
        : error instanceof SyntaxError ? 400
        : message === "Request body is too large" ? 413
        : 502;
      console.error("Notification request failed:", message);
      respond(response, status, status === 502 ? "Telegram notification could not be delivered" : message);
    }
    return;
  }

  if (url.pathname === webhookPath && request.method === "POST") {
    if (request.headers["x-telegram-bot-api-secret-token"] !== webhookSecret) {
      respond(response, 403, "Invalid Telegram webhook secret");
      return;
    }
    try {
      const update = await readJson(request);
      await handleUpdate(update);
      respond(response, 200, "ok");
    } catch (error) {
      console.error("Telegram update failed:", error instanceof Error ? error.message : "Unknown error");
      respond(response, 500, "Telegram update failed");
    }
    return;
  }

  respond(response, 404, "Not found");
});

async function start() {
  const webhookUrl = new URL(webhookPath, publicUrl).toString();
  await telegram("setMyCommands", {
    commands: [
      { command: "start", description: "Приветствие и меню приложения" },
      { command: "app", description: "Открыть VibeMarket" },
      { command: "help", description: "Помощь по командам" },
      { command: "notifications", description: "Какие уведомления приходят" },
    ],
  });
  await telegram("setChatMenuButton", {
    menu_button: {
      type: "web_app",
      text: "Открыть VibeMarket",
      web_app: { url: webAppUrl },
    },
  });
  await telegram("setWebhook", {
    url: webhookUrl,
    secret_token: webhookSecret,
    allowed_updates: ["message"],
  });

  server.listen(port, "0.0.0.0", () => {
    console.log(`VibeMarket Telegram service is listening on port ${port}`);
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  start().catch((error) => {
    console.error("Telegram bot startup failed:", error instanceof Error ? error.message : "Unknown error");
    process.exitCode = 1;
  });
}
