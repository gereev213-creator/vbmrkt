import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";
import worker from "./worker.mjs";

const token = "test-bot-token";
const appOrigin = "https://gereev213-creator.github.io";
const now = Math.floor(Date.now() / 1000);

function signedInitData(user = { id: 1234, first_name: "Test", username: "tester" }) {
  const params = new URLSearchParams({
    auth_date: String(now),
    user: JSON.stringify(user),
  });
  const dataCheckString = [...params.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");
  const secretKey = createHmac("sha256", "WebAppData").update(token).digest();
  params.set("hash", createHmac("sha256", secretKey).update(dataCheckString).digest("hex"));
  return params.toString();
}

function mockDatabase() {
  const writes = [];
  const db = {
    prepare(sql) {
      const statement = {
        values: [],
        bind(...values) {
          this.values = values;
          return this;
        },
        async run() {
          writes.push({ sql, values: this.values });
          return sql.startsWith("INSERT INTO projects")
            ? { meta: { last_row_id: 42 } }
            : { meta: { changes: 1 } };
        },
        async all() {
          return { results: [] };
        },
        async first() {
          if (sql.includes("COUNT(*) AS likes")) return { likes: 6, liked: 1 };
          if (sql === "SELECT id FROM projects WHERE id = ?") return { id: 7 };
          if (sql === "SELECT author_id, title FROM projects WHERE id = ?") return { author_id: "1234", title: "Мой проект" };
          if (sql.includes("FROM projects p JOIN users")) {
            return {
              id: 42, author_id: "1234", username: "tester", first_name: "Test",
              title: "Мой проект", description: "Описание", image: "", tags: '["САЙТ","React"]',
              category: "САЙТ", status: "ГОТОВЫЙ", stack: "React", price: null,
              link: null, includes: "[]", rights: "", market: 0, showcase: 1,
              boost: 0, likes: 0, comments: 0, liked: 0, saved: 0,
            };
          }
          return null;
        },
      };
      return statement;
    },
  };
  return { db, writes };
}

function request(path, { method = "GET", body, initData = signedInitData(), origin = appOrigin } = {}) {
  return new Request(`https://worker.example${path}`, {
    method,
    headers: {
      origin,
      "x-telegram-init-data": initData,
      ...(body ? { "content-type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
}

const env = (DB) => ({ DB, TELEGRAM_BOT_TOKEN: token, WEB_APP_URL: `${appOrigin}/vbmrkt/` });

test("bootstraps the authenticated Telegram profile and shared projects", async () => {
  const { db, writes } = mockDatabase();
  const response = await worker.fetch(request("/api/bootstrap"), env(db));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    user: {
      id: 1234, username: "tester", first_name: "Test",
      last_name: null, photo_url: null,
    },
    projects: [],
  });
  assert.match(writes[0].sql, /INSERT INTO users/);
  assert.equal(writes[0].values[0], "1234");
});

test("creates a persistent project from the authenticated user's input", async () => {
  const { db, writes } = mockDatabase();
  const response = await worker.fetch(request("/api/projects", {
    method: "POST",
    body: {
      title: "Мой проект", desc: "Описание", image: "", tags: ["САЙТ", "React"],
      category: "САЙТ", status: "ГОТОВЫЙ", stack: "React", market: false, showcase: true,
    },
  }), env(db));
  assert.equal(response.status, 201);
  const project = await response.json();
  assert.equal(project.id, 42);
  assert.equal(project.authorId, 1234);
  assert.equal(project.title, "Мой проект");
  assert.ok(writes.some(({ sql }) => sql.startsWith("INSERT INTO projects")));
});

test("persists project likes and returns the shared count", async () => {
  const { db, writes } = mockDatabase();
  const response = await worker.fetch(request("/api/projects/7/like", {
    method: "POST",
    body: { active: true },
  }), env(db));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { liked: true, likes: 6 });
  assert.ok(writes.some(({ sql }) => sql.includes("INSERT OR IGNORE INTO project_likes")));
});

test("rejects unsigned requests and requests from unexpected origins", async () => {
  const { db } = mockDatabase();
  const unsigned = await worker.fetch(request("/api/bootstrap", { initData: "" }), env(db));
  assert.equal(unsigned.status, 401);
  assert.equal((await unsigned.json()).error, "Telegram не передал данные запуска. Откройте приложение кнопкой в чате бота.");
  const invalidSignature = await worker.fetch(request("/api/bootstrap", { initData: "auth_date=1&user=%7B%7D&hash=0000000000000000000000000000000000000000000000000000000000000000" }), env(db));
  assert.equal(invalidSignature.status, 401);
  assert.match((await invalidSignature.json()).error, /Подпись Telegram/);
  const foreignOrigin = await worker.fetch(request("/api/bootstrap", { origin: "https://example.com" }), env(db));
  assert.equal(foreignOrigin.status, 403);
});
