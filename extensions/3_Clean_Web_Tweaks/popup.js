let tab = null;
let host = "";
let injectable = false;
const cssInput = document.getElementById("cssInput");
const hostLabel = document.getElementById("hostLabel");
const toastEl = document.getElementById("toast");

function toast(msg) {
  toastEl.textContent = msg;
  setTimeout(() => { if (toastEl.textContent === msg) toastEl.textContent = ""; }, 2600);
}

// 按需注入（執行完即釋放）；系統頁面 / 受保護頁面會安全提示而唔係靜默失敗
async function exec(func, args = [], allFrames = false) {
  if (!tab || !injectable) { toast("呢類系統頁面唔支援，請喺一般網頁使用"); return null; }
  try {
    const res = await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames }, func, args });
    return res && res[0] ? res[0].result : null;
  } catch (_) {
    toast("此頁面受瀏覽器保護，無法注入");
    return null;
  }
}

// 頁頂/頁底：注入函數要自包含，所以捲動容器偵測喺各函數內聯（window 唔捲動時改用最大嘅內嵌捲動容器）

document.getElementById("btnTop").addEventListener("click", () => exec(() => {
  const root = document.scrollingElement || document.documentElement;
  let target = root;
  if (root.scrollHeight <= window.innerHeight + 40) {
    let bestArea = 0;
    for (const el of document.querySelectorAll("*")) {
      if (el.scrollHeight <= el.clientHeight + 80) continue;
      const st = getComputedStyle(el);
      if (st.overflowY !== "auto" && st.overflowY !== "scroll") continue;
      const r = el.getBoundingClientRect();
      if (r.width * r.height > bestArea && r.width > window.innerWidth * 0.4) { target = el; bestArea = r.width * r.height; }
    }
  }
  target.scrollTo({ top: 0, behavior: "smooth" });
}));

document.getElementById("btnBot").addEventListener("click", () => exec(() => {
  const root = document.scrollingElement || document.documentElement;
  let target = root;
  if (root.scrollHeight <= window.innerHeight + 40) {
    let bestArea = 0;
    for (const el of document.querySelectorAll("*")) {
      if (el.scrollHeight <= el.clientHeight + 80) continue;
      const st = getComputedStyle(el);
      if (st.overflowY !== "auto" && st.overflowY !== "scroll") continue;
      const r = el.getBoundingClientRect();
      if (r.width * r.height > bestArea && r.width > window.innerWidth * 0.4) { target = el; bestArea = r.width * r.height; }
    }
  }
  target.scrollTo({ top: target.scrollHeight, behavior: "smooth" });
}));

document.getElementById("btnUnlock").addEventListener("click", async () => {
  const ok = await exec(() => {
    if (window.__cleanUnlocked) return true; // 避免重複掛 listener
    window.__cleanUnlocked = true;
    const s = document.createElement("style");
    s.id = "__clean_unlock_style__";
    s.textContent = "*, *::before, *::after { user-select: text !important; -webkit-user-select: text !important; -webkit-touch-callout: default !important; }";
    (document.head || document.documentElement).appendChild(s);
    ["contextmenu", "copy", "cut", "paste", "selectstart", "dragstart"].forEach((ev) => {
      window.addEventListener(ev, (e) => e.stopImmediatePropagation(), true);
      document.addEventListener(ev, (e) => e.stopImmediatePropagation(), true);
    });
    ["oncontextmenu", "oncopy", "oncut", "onpaste", "onselectstart", "ondragstart"].forEach((h) => {
      try { document[h] = null; if (document.body) document.body[h] = null; } catch (_) { /* ignore */ }
    });
    // 移除常見「禁止複製」遮罩
    document.querySelectorAll("[oncontextmenu], [oncopy], [onselectstart]").forEach((el) => {
      el.removeAttribute("oncontextmenu"); el.removeAttribute("oncopy"); el.removeAttribute("onselectstart");
    });
    return true;
  }, [], true);
  if (ok) toast("🔓 已解鎖右鍵選單與文字複製！");
});

document.getElementById("btnDark").addEventListener("click", async () => {
  const on = await exec(() => {
    const id = "__clean_dark_mode__";
    const old = document.getElementById(id);
    if (old) { old.remove(); return false; }
    const s = document.createElement("style");
    s.id = id;
    s.textContent = "html { filter: invert(0.92) hue-rotate(180deg) !important; background: #111 !important; } img, video, picture, canvas, svg image, [style*='background-image'] { filter: invert(1) hue-rotate(180deg) !important; }";
    (document.head || document.documentElement).appendChild(s);
    return true;
  });
  if (on !== null) toast(on ? "🌙 已開啟強制深色模式" : "☀️ 已關閉強制深色模式");
});

const CURSORS = {
  default: "",
  neon: `url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='28' height='28' viewBox='0 0 28 28'><path d='M3 2l19 10-8 2-3 9z' fill='%2338bdf8' stroke='%230f172a' stroke-width='2'/></svg>") 2 2, auto`,
  cat: `url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='28' height='28'><text y='22' font-size='22'>🐾</text></svg>") 8 8, auto`,
  cross: "crosshair"
};

document.querySelectorAll(".btn-cur").forEach((btn) => {
  btn.addEventListener("click", async () => {
    const c = CURSORS[btn.dataset.cur] || "";
    const r = await exec((cursorVal) => {
      const id = "__clean_custom_cursor__";
      const old = document.getElementById(id);
      if (old) old.remove();
      if (!cursorVal) return true;
      const s = document.createElement("style");
      s.id = id;
      s.textContent = `*, *::before, *::after { cursor: ${cursorVal} !important; }`;
      (document.head || document.documentElement).appendChild(s);
      return true;
    }, [c]);
    if (r) toast(`🖱️ 游標已切換為：${btn.textContent}`);
  });
});

document.getElementById("btnApplyCss").addEventListener("click", async () => {
  if (!host) return toast("呢類頁面唔支援專屬 CSS");
  const css = cssInput.value;
  const r = await exec((code) => {
    const id = "__clean_stylus_css__";
    let el = document.getElementById(id);
    if (!el) { el = document.createElement("style"); el.id = id; (document.head || document.documentElement).appendChild(el); }
    el.textContent = code;
    return true;
  }, [css]);
  if (!r) return;
  try { await chrome.storage.local.set({ [`css:${host}`]: css }); } catch (_) { /* 儲存失敗唔影響套用 */ }
  toast(`✅ 已套用並儲存 ${host} 嘅專屬 CSS（下次開呢個網站，開 popup 撳套用即可）`);
});

document.getElementById("btnClearCss").addEventListener("click", async () => {
  if (!host) return;
  cssInput.value = "";
  try { await chrome.storage.local.remove(`css:${host}`); } catch (_) { /* ignore */ }
  const r = await exec(() => { const el = document.getElementById("__clean_stylus_css__"); if (el) el.remove(); return true; });
  if (r) toast("🗑️ 已清除此網站 CSS");
});

const archivable = () => tab && /^https?:\/\//i.test(tab.url || "");
document.getElementById("btnWbView").addEventListener("click", () => {
  if (!archivable()) return toast("只支援 http(s) 網頁");
  chrome.tabs.create({ url: `https://web.archive.org/web/*/${tab.url}` });
});
document.getElementById("btnWbSave").addEventListener("click", () => {
  if (!archivable()) return toast("只支援 http(s) 網頁");
  chrome.tabs.create({ url: `https://web.archive.org/save/${tab.url}` });
});

document.addEventListener("DOMContentLoaded", async () => {
  const [active] = await chrome.tabs.query({ active: true, currentWindow: true });
  tab = active || null;
  injectable = Boolean(tab && /^https?:\/\//i.test(tab.url || ""));
  if (tab && tab.url) {
    try {
      host = new URL(tab.url).hostname;
      hostLabel.textContent = host || "系統頁面";
      if (!injectable) host = "";
      if (host) {
        const key = `css:${host}`;
        const saved = await chrome.storage.local.get(key);
        if (saved[key]) cssInput.value = saved[key];
      }
    } catch (_) { hostLabel.textContent = "系統頁面"; host = ""; }
  }
});
