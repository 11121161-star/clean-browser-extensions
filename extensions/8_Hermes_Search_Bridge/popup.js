// 8. Hermes Search Bridge — 全部邏輯住喺 popup，關咗 popup 即刻連記憶體一齊走。
// 無 background / 無 content_scripts / 無 debugger。只用 activeTab 按需注入一次。

const api = typeof browser !== "undefined" ? browser : chrome;
const $ = (id) => document.getElementById(id);

const PRESETS = {
  hermes_bridge: "http://127.0.0.1:8765/v1/chat/completions",
  hermes_proxy: "http://127.0.0.1:8645/v1/chat/completions",
};
const DEFAULTS = { mode: "hermes_bridge", url: PRESETS.hermes_bridge, model: "hermes-agent", key: "", steps: 10, sys: "" };

let settings = { ...DEFAULTS };
let aborter = null;
let lastSnapshot = "";

/* ───────── 注入函式（序列化送入頁面，唔會留低任何嘢） ───────── */

// 擷取一份緊湊嘅頁面快照：標題、網址、可見文字、可互動元素索引表
function pageSnapshot(maxText) {
  const vis = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    const s = getComputedStyle(el);
    return s.visibility !== "hidden" && s.display !== "none" && s.opacity !== "0";
  };
  const label = (el) => {
    const t = (el.getAttribute("aria-label") || el.getAttribute("placeholder") ||
      el.getAttribute("title") || el.value || el.innerText || el.textContent || "").trim();
    return t.replace(/\s+/g, " ").slice(0, 70);
  };
  const sel = "a[href],button,input:not([type=hidden]),select,textarea,[role=button],[role=link],[role=tab],[contenteditable=true]";
  const nodes = Array.prototype.slice.call(document.querySelectorAll(sel)).filter(vis).slice(0, 120);
  nodes.forEach((el, i) => el.setAttribute("data-hsb-idx", String(i)));
  const items = nodes.map((el, i) => {
    const tag = el.tagName.toLowerCase();
    const kind = tag === "input" ? tag + "[" + (el.type || "text") + "]" : tag;
    const href = el.getAttribute && el.getAttribute("href");
    return "[" + i + "] " + kind + " «" + label(el) + "»" + (href ? " → " + String(href).slice(0, 80) : "");
  });
  const body = (document.body ? document.body.innerText : "").replace(/\n{3,}/g, "\n\n").trim();
  return {
    title: document.title,
    url: location.href,
    text: body.slice(0, maxText),
    truncated: body.length > maxText,
    elements: items,
  };
}

// 喺頁面執行一個動作；靠 data-hsb-idx 搵返元素
function pageAct(action, params) {
  const find = (i) => document.querySelector('[data-hsb-idx="' + i + '"]');
  try {
    if (action === "click") {
      const el = find(params.index);
      if (!el) return { ok: false, error: "搵唔到元素 " + params.index };
      el.scrollIntoView({ block: "center" });
      el.click();
      return { ok: true, info: "已撳 [" + params.index + "]" };
    }
    if (action === "type") {
      const el = find(params.index);
      if (!el) return { ok: false, error: "搵唔到元素 " + params.index };
      el.focus();
      if ("value" in el) {
        el.value = params.text;
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
      } else {
        el.textContent = params.text;
      }
      return { ok: true, info: "已輸入到 [" + params.index + "]" };
    }
    if (action === "scroll") {
      window.scrollBy({ top: Number(params.y) || 600, behavior: "instant" });
      return { ok: true, info: "已捲動 " + (params.y || 600) + "px" };
    }
    return { ok: false, error: "未知動作 " + action };
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e) };
  }
}

/* ───────── 工具 ───────── */

async function activeTab() {
  const [tab] = await api.tabs.query({ active: true, currentWindow: true });
  if (!tab) throw new Error("搵唔到當前分頁");
  return tab;
}

async function inject(tabId, func, args) {
  const res = await api.scripting.executeScript({ target: { tabId }, func, args: args || [] });
  if (!res || !res.length) throw new Error("注入失敗（頁面可能唔准注入，例如設定頁或商店頁）");
  return res[0].result;
}

function addStep(title, detail, kind) {
  const log = $("log");
  const first = log.querySelector(".empty");
  if (first) log.innerHTML = "";
  const d = document.createElement("div");
  d.className = "step" + (kind ? " " + kind : "");
  const h = document.createElement("div");
  h.className = "step-h";
  h.textContent = title;
  const b = document.createElement("div");
  b.className = "step-d";
  b.textContent = detail || "";
  d.appendChild(h);
  d.appendChild(b);
  log.appendChild(d);
  log.scrollTop = log.scrollHeight;
}

function toast(msg) {
  $("toast").textContent = msg;
  setTimeout(() => ($("toast").textContent = ""), 1800);
}

/* ───────── 設定 ───────── */

async function loadSettings() {
  const got = await api.storage.local.get("hsb");
  settings = Object.assign({}, DEFAULTS, (got && got.hsb) || {});
  $("mode").value = settings.mode;
  $("url").value = settings.url;
  $("model").value = settings.model;
  $("key").value = settings.key;
  $("steps").value = settings.steps;
  $("sys").value = settings.sys;
}

$("mode").addEventListener("change", () => {
  const m = $("mode").value;
  if (PRESETS[m]) $("url").value = PRESETS[m];
});

$("save").addEventListener("click", async () => {
  settings = {
    mode: $("mode").value,
    url: $("url").value.trim() || PRESETS.hermes_bridge,
    model: $("model").value.trim() || "hermes-agent",
    key: $("key").value.trim(),
    steps: Math.max(1, Math.min(30, Number($("steps").value) || 10)),
    sys: $("sys").value.trim(),
  };
  await api.storage.local.set({ hsb: settings });
  toast("已儲存");
  checkHealth();
});

/* ───────── 橋接健康檢查 ───────── */

async function checkHealth() {
  const pill = $("health");
  let origin;
  try {
    origin = new URL(settings.url).origin;
  } catch (_) {
    pill.textContent = "URL 無效";
    pill.className = "pill bad";
    return;
  }
  pill.textContent = "檢查中…";
  pill.className = "pill";
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 2500);
    const r = await fetch(origin + "/health", { signal: ctl.signal });
    clearTimeout(t);
    pill.textContent = r.ok ? "橋接已連線" : "橋接 HTTP " + r.status;
    pill.className = "pill " + (r.ok ? "ok" : "bad");
  } catch (_) {
    pill.textContent = "橋接未啟動";
    pill.className = "pill bad";
    pill.title = "請先跑 bridge/start_bridge.sh";
  }
}
$("health").addEventListener("click", checkHealth);

/* ───────── 讀頁面 ───────── */

function renderSnapshot(snap) {
  lastSnapshot =
    "# " + snap.title + "\n" + snap.url + "\n\n## 可互動元素\n" +
    snap.elements.join("\n") + "\n\n## 內文\n" + snap.text + (snap.truncated ? "\n…（已截斷）" : "");
  const out = $("snapout");
  out.innerHTML = "";
  const pre = document.createElement("div");
  pre.className = "step-d";
  pre.textContent = lastSnapshot;
  out.appendChild(pre);
}

$("snap").addEventListener("click", async () => {
  try {
    const tab = await activeTab();
    renderSnapshot(await inject(tab.id, pageSnapshot, [6000]));
  } catch (e) {
    $("snapout").innerHTML = "";
    addStepTo($("snapout"), String((e && e.message) || e));
  }
});

function addStepTo(el, text) {
  const d = document.createElement("div");
  d.className = "step-d";
  d.textContent = "⚠️ " + text;
  el.appendChild(d);
}

$("copy").addEventListener("click", async () => {
  if (!lastSnapshot) return;
  await navigator.clipboard.writeText(lastSnapshot);
  $("copy").textContent = "✅ 已複製";
  setTimeout(() => ($("copy").textContent = "📋 複製"), 1500);
});

/* ───────── Agent 迴圈 ───────── */

const SYSTEM = [
  "你係一個喺瀏覽器分頁入面操作嘅 agent。每一步淨係可以回一個 JSON object，唔好有任何其他文字、唔好用 markdown code fence。",
  "格式：{\"thought\":\"你嘅推理\",\"action\":\"click|type|scroll|done\",\"params\":{…}}",
  "  click → params:{\"index\":數字}（用快照入面 [n] 嘅編號）",
  "  type  → params:{\"index\":數字,\"text\":\"要打嘅字\"}",
  "  scroll→ params:{\"y\":數字}（正數向下）",
  "  done  → params:{\"summary\":\"交俾用家嘅最終答案\"}",
  "如果淨係要讀資料同答問題，唔使撳嘢，直接出 done。答案用廣東話。",
].join("\n");

async function callModel(messages, signal) {
  const headers = { "Content-Type": "application/json" };
  if (settings.key) headers.Authorization = "Bearer " + settings.key;
  const r = await fetch(settings.url, {
    method: "POST",
    headers,
    signal,
    body: JSON.stringify({ model: settings.model, messages, temperature: 0.2 }),
  });
  if (!r.ok) throw new Error("端點回 HTTP " + r.status + "：" + (await r.text()).slice(0, 200));
  const data = await r.json();
  const content = data && data.choices && data.choices[0] && data.choices[0].message
    ? data.choices[0].message.content : "";
  if (!content) throw new Error("端點回咗空內容");
  return String(content);
}

function parseAction(raw) {
  let s = raw.trim();
  const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fence) s = fence[1].trim();
  const a = s.indexOf("{"), b = s.lastIndexOf("}");
  if (a === -1 || b === -1) throw new Error("模型冇回 JSON：" + raw.slice(0, 160));
  const obj = JSON.parse(s.slice(a, b + 1));
  if (!obj.action) throw new Error("JSON 缺 action 欄位");
  obj.params = obj.params || {};
  return obj;
}

function setRunning(on) {
  $("run").disabled = on;
  $("stop").disabled = !on;
}

$("stop").addEventListener("click", () => {
  if (aborter) aborter.abort();
  setRunning(false);
  addStep("⏹ 已停止", "由你手動中止");
});

$("run").addEventListener("click", async () => {
  const goal = $("goal").value.trim();
  if (!goal) return;
  $("log").innerHTML = "";
  setRunning(true);
  aborter = new AbortController();
  const signal = aborter.signal;

  const messages = [
    { role: "system", content: SYSTEM + (settings.sys ? "\n\n" + settings.sys : "") },
    { role: "user", content: "任務：" + goal },
  ];

  try {
    const tab = await activeTab();
    addStep("🚀 開始", goal);

    for (let step = 1; step <= settings.steps; step++) {
      if (signal.aborted) return;

      const snap = await inject(tab.id, pageSnapshot, [4000]);
      messages.push({
        role: "user",
        content:
          "【第 " + step + " 步・頁面快照】\n標題：" + snap.title + "\n網址：" + snap.url +
          "\n可互動元素：\n" + snap.elements.join("\n") +
          "\n內文：\n" + snap.text + (snap.truncated ? "\n…（已截斷）" : ""),
      });

      const raw = await callModel(messages, signal);
      messages.push({ role: "assistant", content: raw });

      let act;
      try {
        act = parseAction(raw);
      } catch (e) {
        addStep("⚠️ 第 " + step + " 步：解析失敗", String((e && e.message) || e), "error");
        messages.push({ role: "user", content: "你頭先冇回合法 JSON。請淨係回一個 JSON object。" });
        continue;
      }

      if (act.action === "done") {
        addStep("✅ 完成", act.params.summary || act.thought || "(無摘要)", "done");
        setRunning(false);
        return;
      }

      addStep("第 " + step + " 步：" + act.action, (act.thought || "") + "\n" + JSON.stringify(act.params));
      const res = await inject(tab.id, pageAct, [act.action, act.params]);
      messages.push({
        role: "user",
        content: res && res.ok ? "動作成功：" + res.info : "動作失敗：" + ((res && res.error) || "未知錯誤"),
      });
      if (!res || !res.ok) addStep("⚠️ 動作失敗", (res && res.error) || "未知錯誤", "error");

      await new Promise((r) => setTimeout(r, 450));
    }
    addStep("⏱ 到達步數上限", "可以喺設定調高「最多步數」", "error");
  } catch (e) {
    if (!signal.aborted) addStep("❌ 出錯", String((e && e.message) || e), "error");
  } finally {
    setRunning(false);
  }
});

/* ───────── 介面初始化 ───────── */

document.querySelectorAll(".tab").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach((b) => b.classList.remove("active"));
    document.querySelectorAll(".panel").forEach((p) => p.classList.remove("active"));
    btn.classList.add("active");
    $("panel-" + btn.dataset.tab).classList.add("active");
  });
});

document.querySelectorAll(".chip").forEach((c) => {
  c.addEventListener("click", () => ($("goal").value = c.dataset.goal));
});

(async () => {
  await loadSettings();
  checkHealth();
  try {
    const tab = await activeTab();
    $("tabinfo").textContent = "📍 " + (tab.title || tab.url || "");
  } catch (_) {
    $("tabinfo").textContent = "📍 —";
  }
})();
