"""工程計算器 — 先算外勞工資與獎金,再算出台工每工可分得多少。"""

import csv
import json
import os
import sys
import tkinter as tk
from datetime import datetime
from tkinter import filedialog, messagebox, ttk

# 打包成 EXE 時,紀錄檔放在 EXE 旁邊(而不是暫存解壓目錄)
if getattr(sys, "frozen", False):
    APP_DIR = os.path.dirname(os.path.abspath(sys.executable))
else:
    APP_DIR = os.path.dirname(os.path.abspath(__file__))
DATA_FILE = os.path.join(APP_DIR, "工程紀錄.json")
HOURS_PER_DAY = 8  # 一工 = 8 小時

FIELDS = [
    # key, label, unit
    ("name", "工程名稱", ""),
    ("tons", "總噸數", "噸"),
    ("price", "每噸單價", "元/噸"),
    ("tw_hours", "台工時數", "小時"),
    ("fw_hours", "外勞時數", "小時"),
    ("fw_wage", "外勞每工價錢", "元/工"),
    ("fw_bonus", "外勞獎金", "元/噸"),
]
NUM_KEYS = [k for k, *_ in FIELDS[1:]]


def normalize(d):
    """補齊舊紀錄:以「工」儲存的換成小時,缺少的欄位補 0。"""
    for p in ("tw", "fw"):
        if f"{p}_hours" not in d:
            d[f"{p}_hours"] = d.pop(f"{p}_days", 0) * HOURS_PER_DAY
    for k in NUM_KEYS:
        d.setdefault(k, 0)
    return d


def fmt(value, digits=0):
    if value is None:
        return "—"
    return f"{value:,.{digits}f}"


def calculate(d):
    """依輸入值計算結果。"""
    def div(a, b):
        return a / b if b else None

    total = d["tons"] * d["price"]
    tw_days = d["tw_hours"] / HOURS_PER_DAY
    fw_days = d["fw_hours"] / HOURS_PER_DAY
    days = tw_days + fw_days

    # 噸數依工數(時數 ÷ 8)比例分配
    fw_tons = d["tons"] * fw_days / days if days else 0
    tw_tons = d["tons"] * tw_days / days if days else 0

    fw_pay = fw_days * d["fw_wage"]          # 外勞工資
    fw_bonus_total = fw_tons * d["fw_bonus"]  # 外勞獎金總額(以外勞分到的噸數計)
    fw_cost = fw_pay + fw_bonus_total         # 外勞總費用
    tw_cost = total - fw_cost                 # 台工總費用(扣掉外勞後剩下的錢)

    return {
        "total": total,
        "fw_tons": fw_tons,
        "tw_tons": tw_tons,
        "hours": d["tw_hours"] + d["fw_hours"],
        "days": days,
        "tw_days": tw_days,
        "fw_days": fw_days,
        "fw_pay": fw_pay,
        "fw_bonus_total": fw_bonus_total,
        "fw_cost": fw_cost,
        "tw_cost": tw_cost,
        "fw_per_day": div(fw_cost, fw_days),
        "fw_per_hour": div(fw_cost, d["fw_hours"]),
        "tw_per_day": div(tw_cost, tw_days),
        "tw_per_hour": div(tw_cost, d["tw_hours"]),
        "per_day": div(total, days),
        "tons_per_day": div(d["tons"], days),
    }


class App(tk.Tk):
    def __init__(self):
        super().__init__()
        self.title("工程計算器")
        self.geometry("1200x900")
        self.minsize(900, 600)

        self.font = ("Microsoft JhengHei UI", 12)
        self.font_bold = ("Microsoft JhengHei UI", 12, "bold")
        self.font_big = ("Microsoft JhengHei UI", 18, "bold")

        style = ttk.Style(self)
        style.theme_use("clam")
        style.configure(".", font=self.font)
        style.configure("Treeview", rowheight=28, font=("Microsoft JhengHei UI", 11))
        style.configure("Treeview.Heading", font=("Microsoft JhengHei UI", 11, "bold"))
        style.configure("TLabelframe.Label", font=self.font_bold)
        style.configure("Accent.TButton", font=self.font_bold)

        self.vars = {key: tk.StringVar() for key, *_ in FIELDS}
        self.result_vars = {}
        self.records = self.load_records()
        self.editing_index = None

        self.build_ui()
        for v in self.vars.values():
            v.trace_add("write", lambda *_: self.update_results())
        self.refresh_table()
        self.update_results()

    # ---------- UI ----------
    def build_ui(self):
        top = ttk.Frame(self, padding=12)
        top.pack(fill="x")

        # 輸入區
        form = ttk.LabelFrame(top, text="輸入資料", padding=12)
        form.pack(side="left", fill="y")

        self.entries = {}
        for row, (key, label, unit) in enumerate(FIELDS):
            ttk.Label(form, text=label).grid(row=row, column=0, sticky="e", padx=(0, 8), pady=5)
            width = 26 if key == "name" else 16
            e = ttk.Entry(form, textvariable=self.vars[key], width=width, font=self.font)
            e.grid(row=row, column=1, sticky="w", pady=5, columnspan=2 if key == "name" else 1)
            e.bind("<Return>", lambda _e, r=row: self.focus_next(r))
            self.entries[key] = e
            if unit:
                ttk.Label(form, text=unit).grid(row=row, column=2, sticky="w", padx=(6, 0))

        ttk.Label(form, text=f"※ 一工 = {HOURS_PER_DAY} 小時;時數可輸入小數(如 4.5)",
                  foreground="#666").grid(row=len(FIELDS), column=0, columnspan=3, pady=(8, 0), sticky="w")

        btns = ttk.Frame(form)
        btns.grid(row=len(FIELDS) + 1, column=0, columnspan=3, pady=(12, 0), sticky="we")
        self.save_btn = ttk.Button(btns, text="儲存紀錄", style="Accent.TButton", command=self.save)
        self.save_btn.pack(side="left", padx=(0, 6))
        ttk.Button(btns, text="清除", command=self.clear).pack(side="left")

        # 結果區
        res = ttk.LabelFrame(top, text="計算結果", padding=12)
        res.pack(side="left", fill="both", expand=True, padx=(12, 0))

        ttk.Label(res, text="工程總價").grid(row=0, column=0, columnspan=2, sticky="w")
        ttk.Label(res, text="台工每工金額").grid(row=0, column=2, columnspan=2, sticky="w", padx=(24, 0))
        self.result_vars["total"] = tk.StringVar()
        self.result_vars["tw_per_day_big"] = tk.StringVar()
        ttk.Label(res, textvariable=self.result_vars["total"], font=self.font_big,
                  foreground="#1a5fb4").grid(row=1, column=0, columnspan=2, sticky="w", pady=(0, 8))
        self.tw_per_day_label = ttk.Label(res, textvariable=self.result_vars["tw_per_day_big"], font=self.font_big)
        self.tw_per_day_label.grid(row=1, column=2, columnspan=2, sticky="w", pady=(0, 8), padx=(24, 0))

        # 外勞(左)/台工(右)兩欄對照,名稱一致
        pairs = [
            ("tons", "分到噸數"),
            ("days", "工數"),
            ("per_hour", "每小時金額"),
            ("per_day", "每工金額"),
            ("cost", "總費用"),
        ]
        self.result_labels = {}
        for i, (suffix, label) in enumerate(pairs):
            r = 2 + i
            for c, prefix, name in ((0, "fw", "外勞"), (2, "tw", "台工")):
                key = f"{prefix}_{suffix}"
                ttk.Label(res, text=f"{name}{label}:").grid(
                    row=r, column=c, sticky="e", pady=4, padx=(0 if c == 0 else 24, 4))
                self.result_vars[key] = tk.StringVar()
                lbl = ttk.Label(res, textvariable=self.result_vars[key], font=self.font_bold)
                lbl.grid(row=r, column=c + 1, sticky="w")
                self.result_labels[key] = lbl

        self.result_vars["fw_detail"] = tk.StringVar()
        ttk.Label(res, textvariable=self.result_vars["fw_detail"], foreground="#666").grid(
            row=8, column=0, columnspan=4, sticky="w", pady=(2, 0))

        # 總工程計算
        ttk.Separator(res, orient="horizontal").grid(row=9, column=0, columnspan=4, sticky="we", pady=(10, 6))
        ttk.Label(res, text="總工程計算", font=self.font_bold).grid(row=10, column=0, columnspan=4, sticky="w")
        totals = ttk.Frame(res)
        totals.grid(row=11, column=0, columnspan=4, sticky="w", pady=(4, 0))
        for i, (key, label) in enumerate((("hours", "總時數"), ("per_day", "每工產值"),
                                          ("tons_per_day", "每工噸數"))):
            ttk.Label(totals, text=label + ":").grid(row=0, column=i * 2, sticky="e", padx=(0 if i == 0 else 24, 4))
            self.result_vars[key] = tk.StringVar()
            ttk.Label(totals, textvariable=self.result_vars[key], font=self.font_bold).grid(
                row=0, column=i * 2 + 1, sticky="w")

        ttk.Label(res, foreground="#666", justify="left", text=(
            f"※ 工數 = 時數 ÷ {HOURS_PER_DAY};噸數依工數比例分配\n"
            "※ 外勞總費用 = 外勞工數 × 每工價錢 + 獎金(外勞分到噸數 × 每噸獎金)\n"
            "※ 台工總費用 = 工程總價 − 外勞總費用\n"
            "※ 每工金額 = 總費用 ÷ 工數;每小時金額 = 總費用 ÷ 時數"
        )).grid(row=12, column=0, columnspan=4, sticky="w", pady=(10, 0))

        # 紀錄表
        hist = ttk.LabelFrame(self, text="工程紀錄(雙擊可載入修改)", padding=8)
        hist.pack(fill="both", expand=True, padx=12, pady=(0, 12))

        cols = [("name", "工程名稱", 115), ("tons", "噸數", 65), ("price", "單價", 70),
                ("total", "總價", 95), ("fw_hours", "外勞時數", 75), ("tw_hours", "台工時數", 75),
                ("fw_cost", "外勞總費用", 95), ("tw_cost", "台工總費用", 95),
                ("fw_per_day", "外勞每工", 80), ("tw_per_day", "台工每工", 80),
                ("per_day", "每工產值", 80), ("tons_per_day", "每工噸數", 75),
                ("time", "儲存時間", 145)]
        hb = ttk.Frame(hist)  # 按鈕列先放在底部,視窗變矮時也不會被擠掉
        hb.pack(side="bottom", fill="x", pady=(8, 0))
        frame = ttk.Frame(hist)
        frame.pack(fill="both", expand=True)
        self.tree = ttk.Treeview(frame, columns=[c[0] for c in cols], show="headings", selectmode="browse")
        for key, label, w in cols:
            self.tree.heading(key, text=label)
            self.tree.column(key, width=w, anchor="w" if key == "name" else "e")
        sb = ttk.Scrollbar(frame, orient="vertical", command=self.tree.yview)
        self.tree.configure(yscrollcommand=sb.set)
        self.tree.pack(side="left", fill="both", expand=True)
        sb.pack(side="right", fill="y")
        self.tree.bind("<Double-1>", lambda _e: self.load_selected())

        ttk.Button(hb, text="載入選取", command=self.load_selected).pack(side="left")
        ttk.Button(hb, text="刪除選取", command=self.delete_selected).pack(side="left", padx=6)
        ttk.Button(hb, text="匯出 Excel (CSV)", command=self.export_csv).pack(side="right")

        self.entries["name"].focus_set()

    def focus_next(self, row):
        keys = [k for k, *_ in FIELDS]
        if row + 1 < len(keys):
            self.entries[keys[row + 1]].focus_set()
        else:
            self.save()

    # ---------- 數值處理 ----------
    def read_inputs(self, strict=False):
        """讀取輸入。strict=True 時遇到錯誤會拋出 ValueError 並附欄位名稱。"""
        data = {"name": self.vars["name"].get().strip()}
        for key, label, _ in FIELDS[1:]:
            raw = self.vars[key].get().strip().replace(",", "")
            if raw == "":
                data[key] = 0
                continue
            try:
                val = float(raw)
            except ValueError:
                if strict:
                    raise ValueError(f"「{label}」請輸入數字")
                val = 0
            if val < 0:
                if strict:
                    raise ValueError(f"「{label}」不可為負數")
                val = 0
            data[key] = val
        return data

    def update_results(self):
        r = calculate(self.read_inputs())
        money = lambda v: "—" if v is None else f"{fmt(v)} 元"
        self.result_vars["total"].set(f"$ {fmt(r['total'])} 元")
        self.result_vars["tw_per_day_big"].set(
            "—(請輸入台工時數)" if r["tw_per_day"] is None else f"$ {fmt(r['tw_per_day'])} 元/工")
        self.tw_per_day_label.configure(
            foreground="#c01c28" if (r["tw_per_day"] or 0) < 0 else "#26a269")

        for p in ("fw", "tw"):
            self.result_vars[f"{p}_tons"].set(
                "—(請輸入時數)" if not r["days"] else f"{fmt(r[f'{p}_tons'], 2)} 噸")
            self.result_vars[f"{p}_days"].set(f"{fmt(r[f'{p}_days'], 2)} 工")
            self.result_vars[f"{p}_cost"].set(money(r[f"{p}_cost"]))
            v = r[f"{p}_per_hour"]
            self.result_vars[f"{p}_per_hour"].set("—" if v is None else f"{fmt(v)} 元/小時")
            v = r[f"{p}_per_day"]
            self.result_vars[f"{p}_per_day"].set("—" if v is None else f"{fmt(v)} 元/工")
        self.result_labels["tw_cost"].configure(foreground="#c01c28" if r["tw_cost"] < 0 else "")
        self.result_vars["fw_detail"].set(
            f"(外勞總費用 = 工資 {fmt(r['fw_pay'])} 元 + 獎金 {fmt(r['fw_bonus_total'])} 元)")

        self.result_vars["hours"].set(f"{fmt(r['hours'], 1)} 小時")
        self.result_vars["per_day"].set("—" if r["per_day"] is None else f"{fmt(r['per_day'])} 元/工")
        self.result_vars["tons_per_day"].set(
            "—" if r["tons_per_day"] is None else f"{fmt(r['tons_per_day'], 2)} 噸/工")

    # ---------- 紀錄 ----------
    def load_records(self):
        if not os.path.exists(DATA_FILE):
            return []
        try:
            with open(DATA_FILE, encoding="utf-8") as f:
                return [normalize(d) for d in json.load(f)]
        except (OSError, json.JSONDecodeError):
            messagebox.showwarning("讀取失敗", "工程紀錄檔讀取失敗,將以空白紀錄開始。")
            return []

    def write_records(self):
        tmp = DATA_FILE + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(self.records, f, ensure_ascii=False, indent=2)
        os.replace(tmp, DATA_FILE)

    def save(self):
        try:
            data = self.read_inputs(strict=True)
        except ValueError as e:
            messagebox.showerror("輸入錯誤", str(e))
            return
        if not data["name"]:
            messagebox.showerror("輸入錯誤", "請輸入工程名稱")
            self.entries["name"].focus_set()
            return
        data["time"] = datetime.now().strftime("%Y-%m-%d %H:%M")

        if self.editing_index is not None and self.editing_index < len(self.records):
            self.records[self.editing_index] = data
        else:
            self.records.append(data)
        try:
            self.write_records()
        except OSError as e:
            messagebox.showerror("儲存失敗", str(e))
            return
        self.refresh_table()
        self.clear()
        messagebox.showinfo("已儲存", f"「{data['name']}」已儲存")

    def clear(self):
        for v in self.vars.values():
            v.set("")
        self.editing_index = None
        self.save_btn.configure(text="儲存紀錄")
        self.entries["name"].focus_set()

    def refresh_table(self):
        self.tree.delete(*self.tree.get_children())
        for i, d in enumerate(self.records):
            r = calculate(d)
            self.tree.insert("", "end", iid=str(i), values=(
                d["name"], fmt(d["tons"], 2), fmt(d["price"]), fmt(r["total"]),
                fmt(d["fw_hours"], 1), fmt(d["tw_hours"], 1),
                fmt(r["fw_cost"]), fmt(r["tw_cost"]),
                fmt(r["fw_per_day"]), fmt(r["tw_per_day"]),
                fmt(r["per_day"]), fmt(r["tons_per_day"], 2),
                d.get("time", ""),
            ))

    def selected_index(self):
        sel = self.tree.selection()
        if not sel:
            messagebox.showinfo("提示", "請先在下方表格選取一筆紀錄")
            return None
        return int(sel[0])

    def load_selected(self):
        i = self.selected_index()
        if i is None:
            return
        d = self.records[i]
        for key, *_ in FIELDS:
            val = d.get(key, "")
            if isinstance(val, float) and val.is_integer():
                val = int(val)
            self.vars[key].set(str(val))
        self.editing_index = i
        self.save_btn.configure(text="更新紀錄")

    def delete_selected(self):
        i = self.selected_index()
        if i is None:
            return
        name = self.records[i]["name"]
        if not messagebox.askyesno("確認刪除", f"確定要刪除「{name}」嗎?"):
            return
        del self.records[i]
        self.write_records()
        if self.editing_index == i:
            self.clear()
        elif self.editing_index is not None and self.editing_index > i:
            self.editing_index -= 1
        self.refresh_table()

    def export_csv(self):
        if not self.records:
            messagebox.showinfo("提示", "目前沒有紀錄可匯出")
            return
        path = filedialog.asksaveasfilename(
            title="匯出", defaultextension=".csv", initialfile="工程紀錄.csv",
            filetypes=[("CSV 檔 (Excel 可開啟)", "*.csv")])
        if not path:
            return
        def rnd(v, n=0):
            return "" if v is None else round(v, n)

        # (欄名, 取值函式)— 欄名與數值放在一起,避免錯位
        columns = [
            ("工程名稱", lambda d, r: d["name"]),
            ("總噸數", lambda d, r: d["tons"]),
            ("每噸單價", lambda d, r: d["price"]),
            ("工程總價", lambda d, r: rnd(r["total"])),
            ("外勞每工價錢(輸入)", lambda d, r: d["fw_wage"]),
            ("外勞獎金(元/噸)", lambda d, r: d["fw_bonus"]),
            ("外勞工資", lambda d, r: rnd(r["fw_pay"])),
            ("外勞獎金總額", lambda d, r: rnd(r["fw_bonus_total"])),
        ]
        for p, name in (("fw", "外勞"), ("tw", "台工")):
            columns += [
                (f"{name}時數", lambda d, r, p=p: d[f"{p}_hours"]),
                (f"{name}工數", lambda d, r, p=p: rnd(r[f"{p}_days"], 2)),
                (f"{name}分到噸數", lambda d, r, p=p: rnd(r[f"{p}_tons"], 2)),
                (f"{name}每小時金額", lambda d, r, p=p: rnd(r[f"{p}_per_hour"])),
                (f"{name}每工金額", lambda d, r, p=p: rnd(r[f"{p}_per_day"])),
                (f"{name}總費用", lambda d, r, p=p: rnd(r[f"{p}_cost"])),
            ]
        columns += [
            ("總時數", lambda d, r: r["hours"]),
            ("每工產值", lambda d, r: rnd(r["per_day"])),
            ("每工噸數", lambda d, r: rnd(r["tons_per_day"], 2)),
            ("儲存時間", lambda d, r: d.get("time", "")),
        ]

        with open(path, "w", newline="", encoding="utf-8-sig") as f:
            w = csv.writer(f)
            w.writerow([h for h, _ in columns])
            for d in self.records:
                r = calculate(d)
                w.writerow([get(d, r) for _, get in columns])
        messagebox.showinfo("匯出完成", f"已匯出至:\n{path}")


if __name__ == "__main__":
    try:
        from ctypes import windll
        windll.shcore.SetProcessDpiAwareness(1)  # 高解析度螢幕字體清晰
    except Exception:
        pass
    App().mainloop()
