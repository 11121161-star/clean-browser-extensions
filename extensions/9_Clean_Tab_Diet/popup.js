// 9. Clean Tab Diet — 全部邏輯住喺 popup，關咗 popup 即刻釋放。無 background / 無 content script。

const api = typeof browser !== "undefined" ? browser : chrome;
const $ = (id) => document.getElementById(id);

const PARK = api.runtime.getURL("park.html");
const HAS_DISCARD = !!(api.tabs && typeof api.tabs.discard === "function");

let dupVictims = [];
let obs = { url: "https://127.0.0.1:27124", key: "", dir: "local notes" };

function toast(msg, isErr) {
  const t = $("toast");
  t.textContent = msg;
  t.className = "toast" + (isErr ? " err" : "");
  if (!isErr) setTimeout(() => (t.textContent = ""), 2600);
}

const isParked = (t) => (t.url || "").startsWith(PARK);

// 比較用：去掉 hash 同常見追蹤參數，令 ?utm_source= 唔會當成另一版
function normalize(url) {
  try {
    const u = new URL(url);
    u.hash = "";
    const junk = /^(utm_|fbclid|gclid|mc_|ref|ref_src|igshid|si$|spm)/i;
    Array.from(u.searchParams.keys()).forEach((k) => {
      if (junk.test(k)) u.searchParams.delete(k);
    });
    return u.origin + u.pathname + (u.searchParams.toString() ? "?" + u.searchParams.toString() : "");
  } catch (_) {
    return url || "";
  }
}

function parkUrlFor(tab) {
  return PARK + "?u=" + encodeURIComponent(tab.url || "") + "&t=" + encodeURIComponent(tab.title || "");
}

function realUrlOf(tab) {
  if (!isParked(tab)) return tab.url || "";
  try {
    return new URL(tab.url).searchParams.get("u") || tab.url;
  } catch (_) {
    return tab.url || "";
  }
}

function realTitleOf(tab) {
  if (!isParked(tab)) return tab.title || "";
  try {
    return new URL(tab.url).searchParams.get("t") || tab.title || "";
  } catch (_) {
    return tab.title || "";
  }
}

/* ───────── 統計 ───────── */

async function refresh() {
  const tabs = await api.tabs.query({});
  const seen = new Map();
  let dup = 0;
  tabs.forEach((t) => {
    const real = realUrlOf(t);
    if (!/^https?:/.test(real)) return;
    const k = normalize(real);
    if (seen.has(k)) dup++;
    else seen.set(k, t);
  });
  $("stTotal").textContent = tabs.length;
  $("stDup").textContent = dup;
  $("stIdle").textContent = tabs.filter((t) => !t.active && !isParked(t)).length;
  $("mode").textContent = HAS_DISCARD ? "原生 discard" : "park 回收";
  $("mode").title = HAS_DISCARD
    ? "本瀏覽器支援 tabs.discard，會用原生休眠"
    : "本瀏覽器（WebKit）無 tabs.discard，改用 park 頁回收 renderer，撳一下即還原";
}

/* ───────── 休眠 ───────── */

async function sleepTab(tab) {
  if (HAS_DISCARD) {
    try {
      await api.tabs.discard(tab.id);
      return "discard";
    } catch (_) {
      /* 落 park 方案 */
    }
  }
  await api.tabs.update(tab.id, { url: parkUrlFor(tab) });
  return "park";
}

$("sleepOther").addEventListener("click", async () => {
  $("sleepOther").disabled = true;
  try {
    const tabs = await api.tabs.query({});
    const targets = tabs.filter((t) => !t.active && !isParked(t) && /^https?:/.test(t.url || ""));
    if (!targets.length) return toast("冇嘢需要休眠");
    let d = 0, p = 0;
    for (const t of targets) {
      try {
        ((await sleepTab(t)) === "discard" ? d++ : p++);
      } catch (_) { /* 個別分頁失敗唔好拖冧成批 */ }
    }
    toast("已休眠 " + (d + p) + " 個分頁" + (p ? "（park ×" + p + "）" : "") + (d ? "（discard ×" + d + "）" : ""));
    await refresh();
  } catch (e) {
    toast(String((e && e.message) || e), true);
  } finally {
    $("sleepOther").disabled = false;
  }
});

$("wakeAll").addEventListener("click", async () => {
  const tabs = (await api.tabs.query({})).filter(isParked);
  if (!tabs.length) return toast("冇已 park 嘅分頁");
  for (const t of tabs) {
    const u = realUrlOf(t);
    if (u && u !== t.url) {
      try { await api.tabs.update(t.id, { url: u }); } catch (_) { /* skip */ }
    }
  }
  toast("已喚醒 " + tabs.length + " 個分頁");
  await refresh();
});

/* ───────── 重複分頁 ───────── */

$("scanDup").addEventListener("click", async () => {
  const tabs = await api.tabs.query({});
  const keep = new Map();
  dupVictims = [];
  tabs.forEach((t) => {
    const real = realUrlOf(t);
    if (!/^https?:/.test(real)) return; // 只處理正常網頁，唔掂 about: / 設定頁
    const k = normalize(real);
    if (!keep.has(k)) { keep.set(k, t); return; }
    // 留住 active 嗰個；都唔係 active 就留住先開嗰個（id 細）
    const prev = keep.get(k);
    let survivor, victim;
    if (t.active) { survivor = t; victim = prev; }
    else if (prev.active) { survivor = prev; victim = t; }
    else if (t.id < prev.id) { survivor = t; victim = prev; }
    else { survivor = prev; victim = t; }
    keep.set(k, survivor);
    dupVictims.push(victim);
  });
  const list = $("dupList");
  list.innerHTML = "";
  if (!dupVictims.length) {
    list.innerHTML = '<div class="item">冇重複分頁 ✅</div>';
    $("killDup").disabled = true;
  } else {
    dupVictims.forEach((t) => {
      const d = document.createElement("div");
      d.className = "item";
      d.textContent = "• " + (realTitleOf(t) || realUrlOf(t));
      list.appendChild(d);
    });
    $("killDup").disabled = false;
  }
  $("stDup").textContent = dupVictims.length;
});

$("killDup").addEventListener("click", async () => {
  if (!dupVictims.length) return;
  if (!confirm("會關閉 " + dupVictims.length + " 個重複分頁，確定？")) return;
  await api.tabs.remove(dupVictims.map((t) => t.id));
  toast("已關閉 " + dupVictims.length + " 個重複分頁");
  dupVictims = [];
  $("dupList").innerHTML = "";
  $("killDup").disabled = true;
  await refresh();
});

/* ───────── Session 快照 → Markdown ───────── */

function pad(n) { return String(n).padStart(2, "0"); }

function stamp() {
  const d = new Date();
  return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) +
    " " + pad(d.getHours()) + pad(d.getMinutes());
}

function mdEscape(s) {
  return String(s || "").replace(/([\[\]])/g, "\\$1").replace(/\|/g, "\\|").trim();
}

async function buildMarkdown() {
  const wins = await api.windows.getAll({ populate: true });
  const now = new Date().toISOString();
  const lines = [
    "---",
    "created: " + now,
    "source: Clean Tab Diet",
    "browser: Search (WebKit)",
    "tags: [session-snapshot, browser]",
    "---",
    "",
    "# 分頁 Session 快照 " + stamp(),
    "",
  ];
  let count = 0;
  wins.forEach((w, i) => {
    const tabs = (w.tabs || []).filter((t) => /^(https?|file):/.test(realUrlOf(t)));
    if (!tabs.length) return;
    lines.push("## 視窗 " + (i + 1) + "（" + tabs.length + " 個分頁）", "");
    tabs.forEach((t) => {
      count++;
      lines.push("- [" + mdEscape(realTitleOf(t) || realUrlOf(t)) + "](" + realUrlOf(t) + ")" +
        (isParked(t) ? "  `已休眠`" : ""));
    });
    lines.push("");
  });
  lines.push("", "> 合共 " + count + " 個分頁。由 Clean Tab Diet 匯出。");
  return { md: lines.join("\n"), count };
}

$("cp").addEventListener("click", async () => {
  const { md, count } = await buildMarkdown();
  await navigator.clipboard.writeText(md);
  toast("已複製 " + count + " 個分頁嘅 Markdown");
});

$("dl").addEventListener("click", async () => {
  const { md, count } = await buildMarkdown();
  const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "Session " + stamp() + ".md";
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  toast("已下載 " + count + " 個分頁嘅 .md");
});

$("toObs").addEventListener("click", async () => {
  if (!obs.key) {
    return toast("請先喺下面展開設定，填 Obsidian Local REST API 嘅 API Key", true);
  }
  const { md, count } = await buildMarkdown();
  const name = "Session " + stamp() + ".md";
  const path = (obs.dir ? obs.dir.replace(/^\/+|\/+$/g, "") + "/" : "") + name;
  const url = obs.url.replace(/\/+$/, "") + "/vault/" + encodeURI(path);
  try {
    const r = await fetch(url, {
      method: "PUT",
      headers: { "Content-Type": "text/markdown", Authorization: "Bearer " + obs.key },
      body: md,
    });
    if (!r.ok) throw new Error("HTTP " + r.status + " " + (await r.text()).slice(0, 120));
    toast("✅ 已寫入 Obsidian：" + path + "（" + count + " 個分頁）");
  } catch (e) {
    toast("寫入失敗：" + String((e && e.message) || e) +
      "。檢查 Obsidian Local REST API 有冇開、端點同 Key 啱唔啱。", true);
  }
});

/* ───────── 設定 ───────── */

$("saveObs").addEventListener("click", async () => {
  obs = {
    url: $("obsUrl").value.trim() || "https://127.0.0.1:27124",
    key: $("obsKey").value.trim(),
    dir: $("obsDir").value.trim(),
  };
  await api.storage.local.set({ ctd_obs: obs });
  toast("設定已儲存");
});

(async () => {
  const got = await api.storage.local.get("ctd_obs");
  if (got && got.ctd_obs) obs = Object.assign(obs, got.ctd_obs);
  $("obsUrl").value = obs.url;
  $("obsKey").value = obs.key;
  $("obsDir").value = obs.dir;
  await refresh();
})();
