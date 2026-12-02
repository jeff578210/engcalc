"use strict";

const HOURS_PER_DAY = 8;
const API = (window.APP_CONFIG && window.APP_CONFIG.API_BASE || "").replace(/\/+$/, "");
const NUM_KEYS = ["tons", "price", "tw_hours", "fw_hours", "fw_wage", "fw_bonus"];
const LABELS = {
  name: "工程名稱", tons: "總噸數", price: "每噸單價", tw_hours: "台工時數",
  fw_hours: "外勞時數", fw_wage: "外勞每工價錢", fw_bonus: "外勞獎金",
};
const STORE_KEY = "engcalc.records";
const PASS_KEY = "engcalc.passcode";

const $ = (id) => document.getElementById(id);

// ---------- 儲存(本機) ----------
function loadJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (e) {
    return fallback;
  }
}
function saveJSON(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* 無法寫入時仍可使用 */ }
}
function loadPass() {
  try { return localStorage.getItem(PASS_KEY) || ""; } catch (e) { return ""; }
}
function savePass(v) {
  try { v ? localStorage.setItem(PASS_KEY, v) : localStorage.removeItem(PASS_KEY); } catch (e) { /* ignore */ }
}

let records = loadJSON(STORE_KEY, {});   // id -> record(含 _dirty / _deleted 旗標)
let passcode = loadPass();
let editingId = null;

function persist() { saveJSON(STORE_KEY, records); }

// ---------- 計算 ----------
function div(a, b) { return b ? a / b : null; }

function calculate(d) {
  const total = d.tons * d.price;
  const twDays = d.tw_hours / HOURS_PER_DAY;
  const fwDays = d.fw_hours / HOURS_PER_DAY;
  const days = twDays + fwDays;
  // 噸數依工數(時數 ÷ 8)比例分配
  const fwTons = days ? d.tons * fwDays / days : 0;
  const twTons = days ? d.tons * twDays / days : 0;
  const fwPay = fwDays * d.fw_wage;
  const fwBonus = fwTons * d.fw_bonus;   // 外勞獎金以外勞分到的噸數計
  const fwCost = fwPay + fwBonus;
  const twCost = total - fwCost;
  return {
    total, days, twDays, fwDays, fwTons, twTons, fwPay, fwBonus, fwCost, twCost,
    hours: d.tw_hours + d.fw_hours,
    fwPerDay: div(fwCost, fwDays), fwPerHour: div(fwCost, d.fw_hours),
    twPerDay: div(twCost, twDays), twPerHour: div(twCost, d.tw_hours),
    perDay: div(total, days), tonsPerDay: div(d.tons, days),
  };
}

const nfCache = {};
function fmt(v, digits = 0) {
  if (v === null || v === undefined || !isFinite(v)) return "—";
  const nf = nfCache[digits] || (nfCache[digits] = new Intl.NumberFormat("zh-TW", {
    minimumFractionDigits: digits, maximumFractionDigits: digits,
  }));
  return nf.format(v);
}
const money = (v) => (v === null ? "—" : `${fmt(v)} 元`);

// ---------- 表單 ----------
function readForm(strict) {
  const data = { name: $("name").value.trim() };
  const errors = [];
  for (const k of NUM_KEYS) {
    const el = $(k);
    const raw = el.value.trim().replace(/,/g, "");
    let val = 0;
    let bad = false;
    if (raw !== "") {
      val = Number(raw);
      if (!isFinite(val)) { bad = true; errors.push(`「${LABELS[k]}」請輸入數字`); val = 0; }
      else if (val < 0) { bad = true; errors.push(`「${LABELS[k]}」不可為負數`); val = 0; }
    }
    el.classList.toggle("invalid", bad);
    data[k] = val;
  }
  if (strict && !data.name) errors.unshift("請輸入工程名稱");
  return { data, errors };
}

function setText(id, text) { $(id).textContent = text; }

function updateResults() {
  const { data } = readForm(false);
  const r = calculate(data);
  setText("r_total", `$ ${fmt(r.total)} 元`);
  setText("r_tw_per_day_big", r.twPerDay === null ? "—(請輸入台工時數)" : `$ ${fmt(r.twPerDay)} 元/工`);
  $("r_tw_per_day_big").classList.toggle("neg", (r.twPerDay || 0) < 0);

  const tonsText = (v) => (r.days ? `${fmt(v, 2)} 噸` : "—(請輸入時數)");
  setText("r_fw_tons", tonsText(r.fwTons));
  setText("r_tw_tons", tonsText(r.twTons));
  setText("r_fw_days", `${fmt(r.fwDays, 2)} 工`);
  setText("r_tw_days", `${fmt(r.twDays, 2)} 工`);
  setText("r_fw_per_hour", r.fwPerHour === null ? "—" : `${fmt(r.fwPerHour)} 元/小時`);
  setText("r_tw_per_hour", r.twPerHour === null ? "—" : `${fmt(r.twPerHour)} 元/小時`);
  setText("r_fw_per_day", r.fwPerDay === null ? "—" : `${fmt(r.fwPerDay)} 元/工`);
  setText("r_tw_per_day", r.twPerDay === null ? "—" : `${fmt(r.twPerDay)} 元/工`);
  setText("r_fw_cost", money(r.fwCost));
  setText("r_tw_cost", money(r.twCost));
  $("r_tw_cost").classList.toggle("neg", r.twCost < 0);
  setText("r_fw_detail", `(外勞總費用 = 工資 ${fmt(r.fwPay)} 元 + 獎金 ${fmt(r.fwBonus)} 元)`);
  setText("r_hours", `${fmt(r.hours, 1)} 小時`);
  setText("r_per_day", r.perDay === null ? "—" : `${fmt(r.perDay)} 元/工`);
  setText("r_tons_per_day", r.tonsPerDay === null ? "—" : `${fmt(r.tonsPerDay, 2)} 噸/工`);
}

function showFormError(msg) {
  const el = $("formError");
  el.textContent = msg || "";
  el.hidden = !msg;
}

function nowText() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function newId() {
  if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
  return "id-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
}

function saveRecord(ev) {
  ev.preventDefault();
  const { data, errors } = readForm(true);
  if (errors.length) {
    showFormError(errors[0]);
    if (!data.name) $("name").focus();
    return;
  }
  showFormError("");
  const id = editingId && records[editingId] ? editingId : newId();
  records[id] = {
    id, ...data, time: nowText(), updatedAt: Date.now(), _dirty: true,
  };
  persist();
  clearForm();
  renderRecords();
  flash(`「${data.name}」已儲存`);
  sync();
}

function clearForm() {
  for (const k of ["name", ...NUM_KEYS]) { $(k).value = ""; $(k).classList.remove("invalid"); }
  editingId = null;
  $("saveBtn").textContent = "儲存紀錄";
  $("editingBadge").hidden = true;
  showFormError("");
  updateResults();
  renderRecords();
}

function loadRecord(id) {
  const r = records[id];
  if (!r) return;
  $("name").value = r.name;
  for (const k of NUM_KEYS) $(k).value = r[k] === 0 ? "0" : String(r[k] ?? "");
  editingId = id;
  $("saveBtn").textContent = "更新紀錄";
  $("editingBadge").hidden = false;
  updateResults();
  renderRecords();
  $("name").scrollIntoView({ behavior: "smooth", block: "center" });
}

function deleteRecord(id) {
  const r = records[id];
  if (!r) return;
  if (!confirm(`確定要刪除「${r.name}」嗎?`)) return;
  records[id] = { ...r, _deleted: true, _dirty: true, updatedAt: Date.now() };
  persist();
  if (editingId === id) clearForm();
  renderRecords();
  sync();
}

// ---------- 紀錄表 ----------
function visibleRecords() {
  const q = $("search").value.trim().toLowerCase();
  return Object.values(records)
    .filter((r) => !r._deleted && (!q || String(r.name).toLowerCase().includes(q)))
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}

function renderRecords() {
  const tbody = $("recordRows");
  tbody.textContent = "";
  const list = visibleRecords();
  for (const d of list) {
    const r = calculate(d);
    const tr = document.createElement("tr");
    tr.dataset.id = d.id;
    if (d._dirty) { tr.classList.add("pending"); tr.title = "尚未上傳到雲端"; }
    if (d.id === editingId) tr.classList.add("selected");
    const cells = [
      d.name, fmt(d.tons, 2), fmt(d.price), fmt(r.total),
      fmt(d.fw_hours, 1), fmt(d.tw_hours, 1), fmt(r.fwCost), fmt(r.twCost),
      fmt(r.fwPerDay), fmt(r.twPerDay), fmt(r.perDay), fmt(r.tonsPerDay, 2), d.time || "",
    ];
    for (const c of cells) {
      const td = document.createElement("td");
      td.textContent = c;
      tr.appendChild(td);
    }
    const td = document.createElement("td");
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "del";
    btn.textContent = "刪除";
    btn.dataset.del = d.id;
    td.appendChild(btn);
    tr.appendChild(td);
    tbody.appendChild(tr);
  }
  $("emptyMsg").hidden = list.length > 0;
  $("emptyMsg").textContent = Object.values(records).some((r) => !r._deleted) ? "沒有符合的紀錄" : "還沒有紀錄";
  updateStatus();
}

// ---------- 匯出 ----------
function exportCSV() {
  const list = visibleRecords();
  if (!list.length) { alert("目前沒有紀錄可匯出"); return; }
  const rnd = (v, n = 0) => (v === null || !isFinite(v) ? "" : Number(v.toFixed(n)));
  const cols = [
    ["工程名稱", (d) => d.name], ["總噸數", (d) => d.tons], ["每噸單價", (d) => d.price],
    ["工程總價", (d, r) => rnd(r.total)],
    ["外勞每工價錢(輸入)", (d) => d.fw_wage], ["外勞獎金(元/噸)", (d) => d.fw_bonus],
    ["外勞工資", (d, r) => rnd(r.fwPay)], ["外勞獎金總額", (d, r) => rnd(r.fwBonus)],
    ["外勞時數", (d) => d.fw_hours], ["外勞工數", (d, r) => rnd(r.fwDays, 2)],
    ["外勞分到噸數", (d, r) => rnd(r.fwTons, 2)], ["外勞每小時金額", (d, r) => rnd(r.fwPerHour)],
    ["外勞每工金額", (d, r) => rnd(r.fwPerDay)], ["外勞總費用", (d, r) => rnd(r.fwCost)],
    ["台工時數", (d) => d.tw_hours], ["台工工數", (d, r) => rnd(r.twDays, 2)],
    ["台工分到噸數", (d, r) => rnd(r.twTons, 2)], ["台工每小時金額", (d, r) => rnd(r.twPerHour)],
    ["台工每工金額", (d, r) => rnd(r.twPerDay)], ["台工總費用", (d, r) => rnd(r.twCost)],
    ["總時數", (d, r) => r.hours], ["每工產值", (d, r) => rnd(r.perDay)],
    ["每工噸數", (d, r) => rnd(r.tonsPerDay, 2)], ["儲存時間", (d) => d.time || ""],
  ];
  const esc = (v) => {
    const s = String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [cols.map((c) => esc(c[0])).join(",")];
  for (const d of list) {
    const r = calculate(d);
    lines.push(cols.map((c) => esc(c[1](d, r))).join(","));
  }
  const blob = new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `工程紀錄_${nowText().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

// ---------- 雲端同步 ----------
let syncing = false;
let syncAgain = false;
let lastSyncError = "";

async function api(method, path, body) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 20000);
  try {
    const headers = { "x-passcode": passcode };
    if (body) headers["content-type"] = "application/json";
    const res = await fetch(API + path, {
      method, headers, body: body ? JSON.stringify(body) : undefined,
      cache: "no-store", signal: ctrl.signal,
    });
    if (!res.ok && !(method === "DELETE" && res.status === 404)) {
      const err = new Error(`HTTP ${res.status}`);
      err.status = res.status;
      throw err;
    }
    return res.status === 204 || res.status === 404 ? null : await res.json();
  } finally {
    clearTimeout(timer);
  }
}

function stripLocal(r) {
  const { _dirty, _deleted, ...rest } = r;
  return rest;
}

async function sync() {
  if (!API || !passcode || !navigator.onLine) { updateStatus(); return; }
  if (syncing) { syncAgain = true; return; }
  syncing = true;
  updateStatus();
  try {
    // 1. 上傳本機尚未同步的變更
    for (const r of Object.values(records).filter((x) => x._dirty)) {
      if (r._deleted) {
        await api("DELETE", `/records/${encodeURIComponent(r.id)}`);
        if (records[r.id] && records[r.id].updatedAt === r.updatedAt) delete records[r.id];
      } else {
        const saved = await api("PUT", `/records/${encodeURIComponent(r.id)}`, stripLocal(r));
        // 上傳期間若又被修改,保留新的本機版本
        if (records[r.id] && records[r.id].updatedAt === r.updatedAt) records[r.id] = saved;
      }
      persist();
    }
    // 2. 下載雲端全部紀錄
    const list = await api("GET", "/records");
    const serverIds = new Set();
    for (const s of list) {
      serverIds.add(s.id);
      const local = records[s.id];
      if (!local || !local._dirty) records[s.id] = s;
    }
    for (const id of Object.keys(records)) {
      if (!records[id]._dirty && !serverIds.has(id)) delete records[id];  // 已在別台裝置刪除
    }
    persist();
    lastSyncError = "";
  } catch (e) {
    if (e.status === 401) {
      passcode = "";
      savePass("");
      lastSyncError = "";
      openPassDialog("密碼錯誤,請重新輸入");
    } else {
      lastSyncError = e.name === "AbortError" ? "連線逾時" : "同步失敗";
    }
  } finally {
    syncing = false;
    renderRecords();
    if (syncAgain) { syncAgain = false; sync(); }
  }
}

function updateStatus() {
  const el = $("syncStatus");
  const pending = Object.values(records).filter((r) => r._dirty).length;
  const tail = pending ? `,${pending} 筆待上傳` : "";
  let text, cls;
  if (!API) { text = "只存在這台裝置"; cls = "warn"; }
  else if (!passcode) { text = `未輸入密碼${tail}`; cls = "warn"; }
  else if (syncing) { text = "同步中…"; cls = ""; }
  else if (!navigator.onLine) { text = `離線中${tail}`; cls = "warn"; }
  else if (lastSyncError) { text = `${lastSyncError}${tail}`; cls = "err"; }
  else if (pending) { text = `${pending} 筆待上傳`; cls = "warn"; }
  else { text = "✓ 已同步"; cls = "ok"; }
  el.textContent = text;
  el.className = "status " + cls;
}

// ---------- 密碼 ----------
function openPassDialog(msg) {
  if (!API) return;
  const dlg = $("passDialog");
  $("passError").textContent = msg || "";
  $("passError").hidden = !msg;
  $("passInput").value = "";
  if (!dlg.open) dlg.showModal();
  setTimeout(() => $("passInput").focus(), 50);
}

async function submitPass(ev) {
  ev.preventDefault();
  const value = $("passInput").value.trim();
  if (!value) { $("passError").textContent = "請輸入密碼"; $("passError").hidden = false; return; }
  if (navigator.onLine) {
    try {
      const prev = passcode;
      passcode = value;
      await api("GET", "/ping");
      passcode = prev;
    } catch (e) {
      passcode = "";
      $("passError").textContent = e.status === 401 ? "密碼錯誤" : "無法連線到雲端,請稍後再試";
      $("passError").hidden = false;
      return;
    }
  }
  passcode = value;
  savePass(value);
  $("passDialog").close();
  sync();
}

// ---------- 其他 ----------
let flashTimer;
function flash(msg) {
  const el = $("syncStatus");
  clearTimeout(flashTimer);
  el.textContent = msg;
  el.className = "status ok";
  flashTimer = setTimeout(updateStatus, 1500);
}

function init() {
  const inputs = ["name", ...NUM_KEYS];
  for (const [i, k] of inputs.entries()) {
    const el = $(k);
    el.addEventListener("input", updateResults);
    el.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" || e.isComposing) return;
      e.preventDefault();
      if (i + 1 < inputs.length) $(inputs[i + 1]).focus();
      else $("form").requestSubmit();
    });
  }
  $("form").addEventListener("submit", saveRecord);
  $("clearBtn").addEventListener("click", clearForm);
  $("exportBtn").addEventListener("click", exportCSV);
  $("search").addEventListener("input", renderRecords);
  $("recordRows").addEventListener("click", (e) => {
    const del = e.target.closest("[data-del]");
    if (del) { deleteRecord(del.dataset.del); return; }
    const tr = e.target.closest("tr[data-id]");
    if (tr) loadRecord(tr.dataset.id);
  });
  $("syncStatus").addEventListener("click", () => (API && !passcode ? openPassDialog() : sync()));
  $("passForm").addEventListener("submit", submitPass);
  $("passLater").addEventListener("click", () => $("passDialog").close());

  window.addEventListener("online", sync);
  window.addEventListener("offline", updateStatus);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) sync(); });
  setInterval(() => { if (!document.hidden) sync(); }, 60000);

  updateResults();
  renderRecords();
  if (API && !passcode) openPassDialog();
  else sync();

  if ("serviceWorker" in navigator && location.protocol === "https:") {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
}

init();
