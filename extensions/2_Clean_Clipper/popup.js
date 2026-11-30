let tab = null;
const vaultEl = document.getElementById("vault");
const folderEl = document.getElementById("folder");
const modeText = document.getElementById("modeText");
const previewEl = document.getElementById("preview");
const toastEl = document.getElementById("toast");

function toast(msg) {
  toastEl.textContent = msg;
  setTimeout(() => { if (toastEl.textContent === msg) toastEl.textContent = ""; }, 2600);
}

function savePrefs() {
  chrome.storage.local.set({ vault: vaultEl.value.trim(), folder: folderEl.value.trim() });
}
vaultEl.addEventListener("change", savePrefs);
folderEl.addEventListener("change", savePrefs);

async function extractMarkdown() {
  const [{ result }] = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: () => {
      const host = location.hostname;
      const title = (document.title || "Untitled").trim();
      const url = location.href;
      const now = new Date().toLocaleString("zh-HK", { hour12: false });
      const sel = window.getSelection()?.toString()?.trim();
      let mode = "網頁全文";
      let body = "";

      if (sel) {
        mode = "已選取文字";
        body = sel;
      } else if (host.includes("gemini.google.com")) {
        mode = "Gemini 對話";
        const nodes = document.querySelectorAll("user-query, model-response, message-content");
        body = Array.from(nodes).map((n) => {
          const isUser = n.tagName.toLowerCase().includes("user");
          return (isUser ? "### 🧑 User\n" : "### 🤖 Gemini\n") + n.innerText.trim();
        }).join("\n\n---\n\n");
      } else if (host.includes("perplexity.ai")) {
        mode = "Perplexity 對話";
        const seen = new Set();
        const parts = [];
        document.querySelectorAll("main h1, .prose, [dir='auto']").forEach((el) => {
          const t = el.innerText.trim();
          if (t.length > 8 && !seen.has(t)) { seen.add(t); parts.push(t); }
        });
        body = parts.join("\n\n---\n\n");
      } else if (host.includes("chatgpt.com") || host.includes("claude.ai")) {
        mode = host.includes("claude") ? "Claude 對話" : "ChatGPT 對話";
        const msgs = document.querySelectorAll("[data-message-author-role], .font-claude-message, .font-user-message");
        body = Array.from(msgs).map((m) => m.innerText.trim()).filter(Boolean).join("\n\n---\n\n");
      }

      if (!body) {
        const root = document.querySelector("article, main") || document.body;
        body = root.innerText.trim().slice(0, 30000);
      }

      const md = `---\ntitle: "${title.replace(/"/g, '\\"')}"\nsource: "${url}"\ncreated: "${now}"\n---\n\n# ${title}\n\n> 來源：[${url}](${url})\n\n${body}\n`;
      const filename = title.replace(/[\\/:*?"<>|#^\[\]]/g, "_").slice(0, 80) || "Clipped_Note";
      return { md, filename, mode };
    }
  });
  modeText.textContent = result.mode;
  previewEl.textContent = result.md.slice(0, 350) + (result.md.length > 350 ? "..." : "");
  return result;
}

document.getElementById("btnObs").addEventListener("click", async () => {
  savePrefs();
  try {
    const { md, filename } = await extractMarkdown();
    const v = vaultEl.value.trim();
    const f = folderEl.value.trim().replace(/^\/+|\/+$/g, "");
    const fullName = f ? `${f}/${filename}` : filename;
    const vaultParam = v ? `vault=${encodeURIComponent(v)}&` : "";
    const uri = `obsidian://new?${vaultParam}name=${encodeURIComponent(fullName)}&content=${encodeURIComponent(md)}`;
    await chrome.tabs.create({ url: uri, active: false });
    toast("✅ 已傳送至 Obsidian！");
  } catch (_) { toast("無法提取此頁面"); }
});

document.getElementById("btnDl").addEventListener("click", async () => {
  try {
    const { md, filename } = await extractMarkdown();
    const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${filename}.md`;
    a.click();
    URL.revokeObjectURL(url);
    toast("💾 已下載 .md 檔案！");
  } catch (_) { toast("無法下載此頁面"); }
});

document.getElementById("btnCopy").addEventListener("click", async () => {
  try {
    const { md } = await extractMarkdown();
    await navigator.clipboard.writeText(md);
    toast("📋 已複製 Markdown 到剪貼簿！");
  } catch (_) { toast("複製失敗"); }
});

document.addEventListener("DOMContentLoaded", async () => {
  const saved = await chrome.storage.local.get(["vault", "folder"]);
  if (saved.vault) vaultEl.value = saved.vault;
  if (saved.folder) folderEl.value = saved.folder;
  const [active] = await chrome.tabs.query({ active: true, currentWindow: true });
  tab = active || null;
  if (tab?.url) {
    const h = new URL(tab.url).hostname;
    if (h.includes("gemini")) modeText.textContent = "Gemini 對話";
    else if (h.includes("perplexity")) modeText.textContent = "Perplexity 對話";
    else if (h.includes("chatgpt")) modeText.textContent = "ChatGPT 對話";
    else if (h.includes("claude")) modeText.textContent = "Claude 對話";
    else modeText.textContent = "一般網頁 / 選取文字";
  }
});
