import { buildNotificationMessage, verifyTelegramInitData } from "./telegram-auth.mjs";

const MAX_BODY_BYTES = 16 * 1024;
const MAX_PROJECT_BODY_BYTES = 700 * 1024;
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

function apiResponse(status, body, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...headers },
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
    "access-control-allow-methods": "GET, POST, OPTIONS",
    "access-control-allow-headers": "content-type, x-telegram-init-data",
    vary: "Origin",
  };
}

async function readJson(request, maxBytes = MAX_BODY_BYTES) {
  const reader = request.body?.getReader();
  if (!reader) throw new HttpError(400, "Request body is required");

  const chunks = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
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

function getDatabase(env) {
  if (!env.DB) throw new HttpError(503, "Marketplace database is not configured");
  return env.DB;
}

async function authenticatedUser(request, env) {
  const initData = request.headers.get("x-telegram-init-data");
  let user;
  try {
    user = await verifyTelegramInitData(initData, env.TELEGRAM_BOT_TOKEN);
  } catch (error) {
    const reason = error instanceof Error ? error.message : "";
    const message = reason === "Telegram authorization data is missing"
      ? "Telegram не передал данные запуска. Откройте приложение кнопкой в чате бота."
      : reason === "Telegram authorization data has expired"
        ? "Данные запуска Telegram устарели. Закройте приложение и откройте его снова."
        : reason.includes("hash")
          ? "Подпись Telegram не прошла проверку. Убедитесь, что приложение открыто из нужного бота."
          : "Telegram не передал корректные данные профиля.";
    console.error("Telegram Mini App authorization rejected:", reason || "Unknown error");
    throw new HttpError(401, message);
  }

  const db = getDatabase(env);
  await db.prepare(
    `INSERT INTO users (id, username, first_name, last_name, photo_url, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET username = excluded.username,
       first_name = excluded.first_name, last_name = excluded.last_name,
       photo_url = excluded.photo_url, updated_at = excluded.updated_at`,
  ).bind(String(user.id), user.username, user.first_name, user.last_name, user.photo_url, new Date().toISOString()).run();
  return user;
}

async function notifyUser(env, userId, text) {
  try {
    await sendMessage(env, userId, text);
  } catch (error) {
    console.error("Marketplace notification failed:", error instanceof Error ? error.message : "Unknown error");
  }
}

const parseList = (value) => {
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

function projectFromRow(row) {
  const author = row.username || row.first_name || `user_${row.author_id}`;
  return {
    id: row.id,
    author,
    authorId: Number(row.author_id),
    title: row.title,
    image: row.image,
    desc: row.description,
    tags: parseList(row.tags),
    category: row.category,
    status: row.status,
    stack: row.stack,
    price: row.price == null ? undefined : row.price,
    link: row.link || undefined,
    includes: parseList(row.includes),
    rights: row.rights,
    likes: row.likes,
    comments: row.comments,
    boost: Boolean(row.boost),
    market: Boolean(row.market),
    showcase: Boolean(row.showcase),
    liked: Boolean(row.liked),
    saved: Boolean(row.saved),
  };
}

function cleanString(value, maxLength, field, required = false) {
  if (typeof value !== "string") {
    if (required) throw new HttpError(400, `${field} is required`);
    return "";
  }
  const text = value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim();
  if (required && !text) throw new HttpError(400, `${field} is required`);
  if (text.length > maxLength) throw new HttpError(400, `${field} is too long`);
  return text;
}

function cleanStringList(value, maxItems, maxLength, field) {
  if (!Array.isArray(value) || value.length > maxItems) throw new HttpError(400, `${field} is invalid`);
  return value.map((entry) => cleanString(entry, maxLength, field, true));
}

function projectInput(body) {
  const title = cleanString(body.title, 100, "title", true);
  const desc = cleanString(body.desc, 2000, "description", true);
  const category = cleanString(body.category, 40, "category", true);
  const status = cleanString(body.status, 40, "status", true);
  const stack = cleanString(body.stack, 40, "stack", true);
  const market = body.market === true;
  const showcase = body.showcase === true;
  if (!market && !showcase) throw new HttpError(400, "Project must be listed in a catalog");

  const image = cleanString(body.image, 600_000, "image");
  if (image && !/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(image)) {
    throw new HttpError(400, "Project image is invalid");
  }
  const price = market ? Number(body.price) : null;
  if (market && (!Number.isSafeInteger(price) || price < 1 || price > 1_000_000_000)) {
    throw new HttpError(400, "Project price is invalid");
  }
  const link = cleanString(body.link, 2048, "link") || null;
  if (link && !/^https?:\/\/\S+$/i.test(link)) throw new HttpError(400, "Project link is invalid");

  return {
    title, desc, image, tags: cleanStringList(body.tags ?? [], 8, 40, "tags"),
    category, status, stack, price, link,
    includes: cleanStringList(body.includes ?? [], 8, 80, "includes"),
    rights: cleanString(body.rights, 1000, "rights"),
    market: Number(market), showcase: Number(showcase),
  };
}

async function handleMarketplace(request, env) {
  const headers = corsHeaders(request, env);
  if (!headers) return jsonResponse(403, "Origin is not allowed");
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (!["GET", "POST"].includes(request.method)) return jsonResponse(405, "Method not allowed", headers);

  try {
    const user = await authenticatedUser(request, env);
    const db = getDatabase(env);
    const url = new URL(request.url);
    const path = url.pathname;
    const userId = String(user.id);

    if (path === "/api/bootstrap" && request.method === "GET") {
      const result = await db.prepare(
        `SELECT p.*, u.username, u.first_name, u.last_name,
          (SELECT COUNT(*) FROM project_likes l WHERE l.project_id = p.id) AS likes,
          (SELECT COUNT(*) FROM comments c WHERE c.project_id = p.id) AS comments,
          EXISTS(SELECT 1 FROM project_likes l WHERE l.project_id = p.id AND l.user_id = ?) AS liked,
          EXISTS(SELECT 1 FROM project_favorites f WHERE f.project_id = p.id AND f.user_id = ?) AS saved
         FROM projects p JOIN users u ON u.id = p.author_id
         ORDER BY p.created_at DESC LIMIT 100`,
      ).bind(userId, userId).all();
      return apiResponse(200, {
        user,
        projects: result.results.map(projectFromRow),
      }, headers);
    }

    if (path === "/api/projects" && request.method === "POST") {
      const body = await readJson(request, MAX_PROJECT_BODY_BYTES);
      const project = projectInput(body);
      const result = await db.prepare(
        `INSERT INTO projects
          (author_id, title, description, image, tags, category, status, stack, price, link, includes, rights, market, showcase, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(
        userId, project.title, project.desc, project.image, JSON.stringify(project.tags),
        project.category, project.status, project.stack, project.price, project.link,
        JSON.stringify(project.includes), project.rights, project.market, project.showcase,
        new Date().toISOString(),
      ).run();
      const row = await db.prepare(
        `SELECT p.*, u.username, u.first_name, u.last_name, 0 AS likes, 0 AS comments,
          0 AS liked, 0 AS saved
         FROM projects p JOIN users u ON u.id = p.author_id WHERE p.id = ?`,
      ).bind(result.meta.last_row_id).first();
      return apiResponse(201, projectFromRow(row), headers);
    }

    const projectMatch = path.match(/^\/api\/projects\/(\d+)(?:\/(like|favorite|comments))?$/);
    if (projectMatch) {
      const projectId = Number(projectMatch[1]);
      if (!Number.isSafeInteger(projectId)) throw new HttpError(400, "Project ID is invalid");
      const project = await db.prepare("SELECT id FROM projects WHERE id = ?").bind(projectId).first();
      if (!project) throw new HttpError(404, "Project not found");
      const action = projectMatch[2];

      if (action === "comments" && request.method === "GET") {
        const result = await db.prepare(
          `SELECT c.id, c.text, c.created_at, u.username, u.first_name,
            (SELECT COUNT(*) FROM comment_likes l WHERE l.comment_id = c.id) AS likes,
            EXISTS(SELECT 1 FROM comment_likes l WHERE l.comment_id = c.id AND l.user_id = ?) AS liked
           FROM comments c JOIN users u ON u.id = c.author_id
           WHERE c.project_id = ? ORDER BY c.created_at DESC LIMIT 100`,
        ).bind(userId, projectId).all();
        return apiResponse(200, result.results.map((row) => ({
          id: row.id, text: row.text, name: row.username || row.first_name || "Пользователь",
          color: "#b69cff", time: new Date(row.created_at).toLocaleString("ru-RU"),
          likes: row.likes, liked: Boolean(row.liked),
        })), headers);
      }

      if (action === "comments" && request.method === "POST") {
        const body = await readJson(request);
        const text = cleanString(body.text, 1000, "comment", true);
        const result = await db.prepare(
          "INSERT INTO comments (project_id, author_id, text, created_at) VALUES (?, ?, ?, ?)",
        ).bind(projectId, userId, text, new Date().toISOString()).run();
        const owner = await db.prepare(
          "SELECT p.author_id, p.title FROM projects p WHERE p.id = ?",
        ).bind(projectId).first();
        if (owner && String(owner.author_id) !== userId) {
          const actor = user.username ? `@${user.username}` : user.first_name;
          await notifyUser(env, owner.author_id, `💬 ${actor} прокомментировал проект «${owner.title}»: «${text.slice(0, 160)}»`);
        }
        return apiResponse(201, {
          id: result.meta.last_row_id, text, name: user.username || user.first_name,
          color: "#b69cff", time: "СЕЙЧАС", likes: 0, liked: false,
        }, headers);
      }

      if ((action === "like" || action === "favorite") && request.method === "POST") {
        const body = await readJson(request);
        if (typeof body.active !== "boolean") throw new HttpError(400, "active must be a boolean");
        const table = action === "like" ? "project_likes" : "project_favorites";
        let result;
        if (body.active) {
          result = await db.prepare(`INSERT OR IGNORE INTO ${table} (project_id, user_id) VALUES (?, ?)`).bind(projectId, userId).run();
        } else {
          result = await db.prepare(`DELETE FROM ${table} WHERE project_id = ? AND user_id = ?`).bind(projectId, userId).run();
        }
        if (action === "like" && result.meta.changes > 0) {
          const owner = await db.prepare("SELECT author_id, title FROM projects WHERE id = ?").bind(projectId).first();
          if (owner && String(owner.author_id) !== userId) {
            const actor = user.username ? `@${user.username}` : user.first_name;
            const verb = body.active ? "понравился" : "убрал отметку «Нравится» с";
            await notifyUser(env, owner.author_id, `💜 ${actor} ${verb} вашего проекта «${owner.title}».`);
          }
        }
        if (action === "like") {
          const state = await db.prepare(
            `SELECT COUNT(*) AS likes,
              EXISTS(SELECT 1 FROM project_likes WHERE project_id = ? AND user_id = ?) AS liked
             FROM project_likes WHERE project_id = ?`,
          ).bind(projectId, userId, projectId).first();
          return apiResponse(200, { liked: Boolean(state.liked), likes: state.likes }, headers);
        }
        return apiResponse(200, { saved: body.active }, headers);
      }
    }

    const commentLikeMatch = path.match(/^\/api\/comments\/(\d+)\/like$/);
    if (commentLikeMatch && request.method === "POST") {
      const commentId = Number(commentLikeMatch[1]);
      if (!Number.isSafeInteger(commentId)) throw new HttpError(400, "Comment ID is invalid");
      const comment = await db.prepare("SELECT id FROM comments WHERE id = ?").bind(commentId).first();
      if (!comment) throw new HttpError(404, "Comment not found");
      const body = await readJson(request);
      if (typeof body.active !== "boolean") throw new HttpError(400, "active must be a boolean");
      let result;
      if (body.active) {
        result = await db.prepare("INSERT OR IGNORE INTO comment_likes (comment_id, user_id) VALUES (?, ?)").bind(commentId, userId).run();
      } else {
        result = await db.prepare("DELETE FROM comment_likes WHERE comment_id = ? AND user_id = ?").bind(commentId, userId).run();
      }
      const commentOwner = await db.prepare(
        `SELECT c.author_id, c.text, p.title FROM comments c
         JOIN projects p ON p.id = c.project_id WHERE c.id = ?`,
      ).bind(commentId).first();
      if (result.meta.changes > 0 && commentOwner && String(commentOwner.author_id) !== userId) {
        const actor = user.username ? `@${user.username}` : user.first_name;
        const action = body.active ? "понравился ваш комментарий" : "убрал отметку «Нравится» с вашего комментария";
        await notifyUser(env, commentOwner.author_id, `💜 ${actor} ${action} к проекту «${commentOwner.title}».`);
      }
      const state = await db.prepare(
        `SELECT COUNT(*) AS likes,
          EXISTS(SELECT 1 FROM comment_likes WHERE comment_id = ? AND user_id = ?) AS liked
         FROM comment_likes WHERE comment_id = ?`,
      ).bind(commentId, userId, commentId).first();
      return apiResponse(200, { liked: Boolean(state.liked), likes: state.likes }, headers);
    }

    throw new HttpError(404, "Not found");
  } catch (error) {
    const status = error instanceof HttpError ? error.status : error instanceof SyntaxError ? 400 : 500;
    console.error("Marketplace request failed:", error instanceof Error ? error.message : "Unknown error");
    return apiResponse(status, {
      error: error instanceof HttpError || error instanceof SyntaxError
        ? error.message
        : "Не удалось выполнить действие. Попробуйте позже.",
    }, corsHeaders(request, env) ?? {});
  }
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
        "Привет! Я бот VibeMarket. Открой приложение кнопкой ниже. Я пришлю уведомление о публикации, лайках, избранном и комментариях.",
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
        "Уведомления приходят о публикации проектов, лайках, избранном и комментариях. Чтобы получить уведомления, нажмите /start и откройте приложение через кнопку бота. Оплата и бусты пока не подключены.",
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

    if (url.pathname.startsWith("/api/")) {
      return handleMarketplace(request, env);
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
