"use strict";
const test = require("node:test");
const assert = require("node:assert");
const { checkPasscode, cleanRecord, validId } = require("../src/lib");

const req = (pass) => ({ headers: new Map(pass === undefined ? [] : [["x-passcode", pass]]) });

test("passcode", () => {
  process.env.APP_PASSCODE = "secret-123";
  assert.equal(checkPasscode(req("secret-123")), true);
  assert.equal(checkPasscode(req("wrong")), false);
  assert.equal(checkPasscode(req()), false);
  process.env.APP_PASSCODE = "";
  assert.equal(checkPasscode(req("")), false, "未設定密碼時必須拒絕");
});

test("validId", () => {
  assert.ok(validId("3f2a9c1e-1111-4abc-9def-0123456789ab"));
  assert.ok(!validId("../x"));
  assert.ok(!validId(""));
});

test("cleanRecord", () => {
  const ok = cleanRecord("a1", {
    name: " 測試 ", tons: 90, price: 2500, tw_hours: 160, fw_hours: 80, fw_wage: 2500, fw_bonus: 300,
    updatedAt: 123, time: "2026-12-02 10:00", evil: "x",
  });
  assert.deepEqual(ok.record, {
    id: "a1", name: "測試", tons: 90, price: 2500, tw_hours: 160, fw_hours: 80,
    fw_wage: 2500, fw_bonus: 300, updatedAt: 123, time: "2026-12-02 10:00",
  });
  assert.ok(cleanRecord("a1", { name: "", tons: 1 }).error);
  assert.ok(cleanRecord("a1", { name: "x", tons: -1, price: 0, tw_hours: 0, fw_hours: 0, fw_wage: 0, fw_bonus: 0 }).error);
  assert.ok(cleanRecord("a1", { name: "x", tons: "5", price: 0, tw_hours: 0, fw_hours: 0, fw_wage: 0, fw_bonus: 0 }).error);
});
