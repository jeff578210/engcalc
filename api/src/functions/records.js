"use strict";
const { app } = require("@azure/functions");
const {
  checkPasscode, unauthorized, badRequest, validId, cleanRecord, publicDoc, getContainer,
} = require("../lib");

// 檢查密碼(前端用來確認密碼是否正確)
app.http("ping", {
  methods: ["GET"],
  authLevel: "anonymous",
  route: "ping",
  handler: async (request) => {
    if (!checkPasscode(request)) return unauthorized();
    return { status: 200, jsonBody: { ok: true } };
  },
});

// 取得全部紀錄
app.http("listRecords", {
  methods: ["GET"],
  authLevel: "anonymous",
  route: "records",
  handler: async (request, context) => {
    if (!checkPasscode(request)) return unauthorized();
    const container = await getContainer();
    const { resources } = await container.items
      .query("SELECT * FROM c ORDER BY c.updatedAt DESC")
      .fetchAll();
    context.log(`listRecords: ${resources.length}`);
    return { status: 200, jsonBody: resources.map(publicDoc) };
  },
});

// 新增或更新一筆(較新的 updatedAt 為準)
app.http("putRecord", {
  methods: ["PUT"],
  authLevel: "anonymous",
  route: "records/{id}",
  handler: async (request) => {
    if (!checkPasscode(request)) return unauthorized();
    const id = request.params.id;
    if (!validId(id)) return badRequest("invalid id");
    let body;
    try {
      body = await request.json();
    } catch {
      return badRequest("invalid JSON");
    }
    const { record, error } = cleanRecord(id, body);
    if (error) return badRequest(error);

    const container = await getContainer();
    let existing = null;
    try {
      const { resource } = await container.item(id, id).read();
      existing = resource || null;
    } catch (e) {
      if (e.code !== 404) throw e;
    }
    if (existing && (existing.updatedAt || 0) > record.updatedAt) {
      // 雲端版本較新:不覆蓋,回傳雲端版本
      return { status: 200, jsonBody: publicDoc(existing) };
    }
    const { resource } = await container.items.upsert(record);
    return { status: 200, jsonBody: publicDoc(resource) };
  },
});

// 刪除一筆
app.http("deleteRecord", {
  methods: ["DELETE"],
  authLevel: "anonymous",
  route: "records/{id}",
  handler: async (request) => {
    if (!checkPasscode(request)) return unauthorized();
    const id = request.params.id;
    if (!validId(id)) return badRequest("invalid id");
    const container = await getContainer();
    try {
      await container.item(id, id).delete();
    } catch (e) {
      if (e.code === 404) return { status: 404, jsonBody: { error: "not found" } };
      throw e;
    }
    return { status: 204 };
  },
});
