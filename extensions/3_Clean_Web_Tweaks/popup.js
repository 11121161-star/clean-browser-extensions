let tab = null;
let host = "";
const cssInput = document.getElementById("cssInput");
const hostLabel = document.getElementById("hostLabel");
const toastEl = document.getElementById("toast");

function toast(msg) {
  toastEl.textContent = msg;
  setTimeout(() => { if (toastEl.textContent === msg) toastEl.textContent = ""; }, 2600);
}

async function exec(func, args = []) {
  if (!tab) return null;
  const res = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func, args });
  return res?.[0]?.result;
}

document.getElementById("btnTop").addEventListener("click", () => exec(() => window.scrollTo({ top: 0, behavior: "smooth" })));
document.getElementById("btnBot").addEventListener("click", () => exec(() => window.scrollTo({ top: document.body.scrollHeight, behavior: "smooth" })));

document.getElementById("btnUnlock").addEventListener("click", async () => {
  await exec(() => {
    const s = document.createElement("style");
    s.textContent = "* { user-select: text !important; -webkit-user-select: text !important; }";
    document.head.appendChild(s);
    ["contextmenu", "copy", "selectstart", "mousedown"].forEach((ev) => {
      window.addEventListener(ev, (e) => e.stopPropagation(), true);
    });
  });
  toast("🔓 已解鎖右鍵選單與文字複製！");
});

document.getElementById("btnDark").addEventListener("click", async () => {
  const on = await exec(() => {
    const id = "__clean_dark_mode__";
    const old = document.getElementById(id);
    if (old) { old.remove(); return false; }
    const s = document.createElement("style");
    s.id = id;
    s.textContent = "html { filter: invert(0.92) hue-rotate(180deg) !important; background: #111 !important; } img, video, picture, canvas { filter: invert(1) hue-rotate(180deg) !important; }";
    document.head.appendChild(s);
    return true;
  });
  toast(on ? "🌙 已開啟強制深色模式" : "☀️ 已關閉強制深色模式");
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
    await exec((cursorVal) => {
      const id = "__clean_custom_cursor__";
      const old = document.getElementById(id);
      if (old) old.remove();
      if (!cursorVal) return;
      const s = document.createElement("style");
      s.id = id;
      s.textContent = `*, *::before, *::after { cursor: ${cursorVal} !important; }`;
      document.head.appendChild(s);
    }, [c]);
    toast(`🖱️ 游標已切換為：${btn.textContent}`);
  });
});

document.getElementById("btnApplyCss").addEventListener("click", async () => {
  if (!host) return;
  const css = cssInput.value;
  await chrome.storage.local.set({ [`css:${host}`]: css });
  await exec((code) => {
    const id = "__clean_stylus_css__";
    let el = document.getElementById(id);
    if (!el) { el = document.createElement("style"); el.id = id; document.head.appendChild(el); }
    el.textContent = code;
  }, [css]);
  toast(`✅ 已套用並儲存 ${host} 嘅專屬 CSS`);
});

document.getElementById("btnClearCss").addEventListener("click", async () => {
  if (!host) return;
  cssInput.value = "";
  await chrome.storage.local.remove(`css:${host}`);
  await exec(() => document.getElementById("__clean_stylus_css__")?.remove());
  toast("🗑️ 已清除此網站 CSS");
});

document.getElementById("btnWbView").addEventListener("click", () => {
  if (tab?.url) chrome.tabs.create({ url: `https://web.archive.org/web/*/${tab.url}` });
});
document.getElementById("btnWbSave").addEventListener("click", () => {
  if (tab?.url) chrome.tabs.create({ url: `https://web.archive.org/save/${tab.url}` });
});

document.addEventListener("DOMContentLoaded", async () => {
  const [active] = await chrome.tabs.query({ active: true, currentWindow: true });
  tab = active || null;
  if (tab?.url) {
    try {
      host = new URL(tab.url).hostname;
      hostLabel.textContent = host;
      const saved = await chrome.storage.local.get(`css:${host}`);
      if (saved[`css:${host}`]) cssInput.value = saved[`css:${host}`];
    } catch (_) { hostLabel.textContent = "系統頁面"; }
  }
});
