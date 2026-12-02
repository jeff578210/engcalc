"use strict";
// 共用:密碼檢查、資料驗證、Cosmos DB 連線

const crypto = require("node:crypto");

const NUM_KEYS = ["tons", "price", "tw_hours", "fw_hours", "fw_wage", "fw_bonus"];
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

function sha256(s) {
  return crypto.createHash("sha256").update(String(s), "utf8").digest();
}

/** 以固定時間比較共用密碼;未設定 APP_PASSCODE 時一律拒絕。 */
function checkPasscode(request) {
  const expected = process.env.APP_PASSCODE || "";
  if (!expected) return false;
  const given = request.headers.get("x-passcode") || "";
  return crypto.timingSafeEqual(sha256(given), sha256(expected));
}

const unauthorized = () => ({ status: 401, jsonBody: { error: "unauthorized" } });
const badRequest = (msg) => ({ status: 400, jsonBody: { error: msg } });

function validId(id) {
  return typeof id === "string" && ID_RE.test(id);
}

/** 驗證並只保留允許的欄位。回傳 { record } 或 { error }。 */
function cleanRecord(id, body) {
  if (!body || typeof body !== "object") return { error: "body must be a JSON object" };
  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (!name || name.length > 100) return { error: "name is required (max 100 chars)" };
  const record = { id, name };
  for (const k of NUM_KEYS) {
    const v = body[k];
    if (typeof v !== "number" || !Number.isFinite(v) || v < 0 || v > 1e12) {
      return { error: `${k} must be a non-negative number` };
    }
    record[k] = v;
  }
  const updatedAt = Number(body.updatedAt);
  record.updatedAt = Number.isFinite(updatedAt) && updatedAt > 0 ? updatedAt : Date.now();
  record.time = typeof body.time === "string" ? body.time.slice(0, 32) : "";
  return { record };
}

/** 從 Cosmos 文件移除系統欄位。 */
function publicDoc(doc) {
  if (!doc) return doc;
  const out = { id: doc.id, name: doc.name, time: doc.time || "", updatedAt: doc.updatedAt || 0 };
  for (const k of NUM_KEYS) out[k] = typeof doc[k] === "number" ? doc[k] : 0;
  return out;
}

let containerPromise;
/** 取得 Cosmos DB container(第一次呼叫時建立連線)。 */
function getContainer() {
  if (!containerPromise) {
    const { CosmosClient } = require("@azure/cosmos");
    const client = new CosmosClient({
      endpoint: process.env.COSMOS_ENDPOINT,
      key: process.env.COSMOS_KEY,
    });
    const db = client.database(process.env.COSMOS_DATABASE || "engcalc");
    containerPromise = Promise.resolve(db.container(process.env.COSMOS_CONTAINER || "records"));
  }
  return containerPromise;
}

module.exports = {
  NUM_KEYS, checkPasscode, unauthorized, badRequest, validId, cleanRecord, publicDoc, getContainer,
};
