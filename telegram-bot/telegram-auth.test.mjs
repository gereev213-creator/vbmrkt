import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";
import { buildNotificationMessage, verifyTelegramInitData } from "./telegram-auth.mjs";

const token = "test-bot-token";
const now = 1_800_000_000;

function signedInitData(userId = 1234) {
  const params = new URLSearchParams({
    auth_date: String(now),
    user: JSON.stringify({ id: userId, first_name: "Test" }),
    signature: "telegram-signature",
  });
  const dataCheckString = [...params.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");
  const secretKey = createHmac("sha256", "WebAppData").update(token).digest();
  params.set("hash", createHmac("sha256", secretKey).update(dataCheckString).digest("hex"));
  return params.toString();
}

test("validates signed Telegram Mini App data", async () => {
  assert.deepEqual(await verifyTelegramInitData(signedInitData(), token, now), {
    id: 1234,
    username: null,
    first_name: "Test",
    last_name: null,
    photo_url: null,
  });
});

test("rejects tampered and expired Telegram data", async () => {
  const tampered = new URLSearchParams(signedInitData());
  tampered.set("user", JSON.stringify({ id: 9999 }));
  await assert.rejects(verifyTelegramInitData(tampered.toString(), token, now), /hash does not match/);
  const signatureTampered = new URLSearchParams(signedInitData());
  signatureTampered.set("signature", "changed");
  await assert.rejects(verifyTelegramInitData(signatureTampered.toString(), token, now), /hash does not match/);
  await assert.rejects(verifyTelegramInitData(signedInitData(), token, now + 86_401), /expired/);
  await assert.rejects(verifyTelegramInitData(`${signedInitData()}&user=duplicate`, token, now), /duplicate fields/);
});

test("builds notifications for app events and rejects unknown events", () => {
  assert.equal(buildNotificationMessage("project_published", { title: "Орбита" }), "✅ Проект «Орбита» опубликован.");
  assert.match(buildNotificationMessage("withdrawal_requested", { amount: 1500 }), /1\s?500 ₽ создана/);
  assert.throws(() => buildNotificationMessage("unknown"), /unsupported/);
});
