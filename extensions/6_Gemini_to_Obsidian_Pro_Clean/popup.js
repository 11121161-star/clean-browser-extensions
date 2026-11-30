let tab = null;
let extracted = null;
const vaultEl = document.getElementById("vault");
const folderEl = document.getElementById("folder");
const tagsEl = document.getElementById("tags");
const platformBadge = document.getElementById("platformBadge");
const countLabel = document.getElementById("countLabel");
const turnsList = document.getElementById("turnsList");
const toastEl = document.getElementById("toast");

function toast(msg) {
  toastEl.textContent = msg;
  setTimeout(() => { if (toastEl.textContent === msg) toastEl.textContent = ""; }, 2800);
}

function savePrefs() {
  chrome.storage.local.set({
    g2o_vault: vaultEl.value.trim(),
    g2o_folder: folderEl.value.trim(),
    g2o_tags: tagsEl.value.trim()
  });
}
[vaultEl, folderEl, tagsEl].forEach((el) => el.addEventListener("change", savePrefs));

async function runExtraction() {
  if (!tab) return null;
  const [{ result }] = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: () => {
      function nodeToMd(node, listDepth = 0) {
        if (!node) return "";
        if (node.nodeType === Node.TEXT_NODE) return node.textContent.replace(/\u00a0/g, " ");
        if (node.nodeType !== Node.ELEMENT_NODE) return "";
        const tag = node.tagName.toLowerCase();
        if (["button", "svg", "style", "script", "mat-icon", "model-thoughts-toggle", "message-actions", "tts-control", "nav", "footer"].includes(tag)) return "";
        if (node.getAttribute("aria-hidden") === "true" && !node.classList.contains("katex")) return "";

        if (node.classList.contains("katex") || node.classList.contains("math-inline") || node.classList.contains("math-block")) {
          const ann = node.querySelector('annotation[encoding="application/x-tex"]');
          if (ann) {
            const tex = ann.textContent.trim();
            return node.classList.contains("katex-display") || node.classList.contains("math-block")
              ? `\n$$\n${tex}\n$$\n` : `$${tex}$`;
          }
        }

        if (tag === "code-block" || tag === "pre") {
          const codeEl = node.querySelector("code") || node;
          let lang = "";
          const langHeader = node.querySelector(".code-block-decoration span, .language-label, [class*='lang']");
          if (langHeader && langHeader.textContent.length < 20) {
            lang = langHeader.textContent.trim().toLowerCase().replace(/[^a-z0-9#+-]/g, "");
          }
          if (!lang) {
            const m = (codeEl.className || "").match(/language-([a-z0-9#+-]+)/i);
            if (m) lang = m[1];
          }
          return `\n\`\`\`${lang}\n${codeEl.textContent.replace(/\n$/, "")}\n\`\`\`\n\n`;
        }

        if (tag === "code") return `\`${node.textContent}\``;

        if (tag === "table") {
          const rows = Array.from(node.querySelectorAll("tr"));
          if (!rows.length) return "";
          const lines = rows.map((tr) => {
            const cells = Array.from(tr.querySelectorAll("th, td")).map((c) => nodeToMd(c).replace(/\n+/g, " ").trim().replace(/\|/g, "\\|"));
            return `| ${cells.join(" | ")} |`;
          });
          if (lines.length >= 1) {
            const cols = rows[0].querySelectorAll("th, td").length || 1;
            lines.splice(1, 0, `| ${Array(cols).fill("---").join(" | ")} |`);
          }
          return `\n${lines.join("\n")}\n\n`;
        }

        const children = () => Array.from(node.childNodes).map((c) => nodeToMd(c, listDepth)).join("");
        switch (tag) {
          case "h1": return `\n# ${children().trim()}\n\n`;
          case "h2": return `\n## ${children().trim()}\n\n`;
          case "h3": return `\n### ${children().trim()}\n\n`;
          case "h4": return `\n#### ${children().trim()}\n\n`;
          case "p": return `${children().trim()}\n\n`;
          case "br": return "\n";
          case "hr": return "\n---\n\n";
          case "strong": case "b": { const t = children().trim(); return t ? `**${t}**` : ""; }
          case "em": case "i": { const t = children().trim(); return t ? `*${t}*` : ""; }
          case "a": { const h = node.getAttribute("href"); const t = children().trim(); return h && t ? `[${t}](${h})` : t; }
          case "blockquote": return `\n> ${children().trim().replace(/\n/g, "\n> ")}\n\n`;
          case "ul": {
            const items = Array.from(node.children).filter((c) => c.tagName?.toLowerCase() === "li")
              .map((li) => `${"  ".repeat(listDepth)}- ${Array.from(li.childNodes).map((c) => nodeToMd(c, listDepth + 1)).join("").trim()}`);
            return `\n${items.join("\n")}\n\n`;
          }
          case "ol": {
            const items = Array.from(node.children).filter((c) => c.tagName?.toLowerCase() === "li")
              .map((li, i) => `${"  ".repeat(listDepth)}${i + 1}. ${Array.from(li.childNodes).map((c) => nodeToMd(c, listDepth + 1)).join("").trim()}`);
            return `\n${items.join("\n")}\n\n`;
          }
          default: return children();
        }
      }

      const host = location.hostname;
      const url = location.href;
      const title = (document.title || "AI Conversation").replace(/\s*[-|–]\s*(Google Gemini|ChatGPT|Claude|Perplexity|DeepSeek|Grok|Google AI Studio)$/i, "").trim();
      const turns = [];
      let platform = "Web Page";

      const addTurn = (role, el) => {
        const md = nodeToMd(el).replace(/\n{3,}/g, "\n\n").trim();
        if (md) turns.push({ role, md });
      };

      if (host.includes("gemini.google.com")) {
        platform = "Gemini";
        document.querySelectorAll("user-query, model-response").forEach((b) => {
          const isUser = b.tagName.toLowerCase() === "user-query";
          const target = isUser
            ? (b.querySelector(".query-text, .user-query-text") || b)
            : (b.querySelector(".markdown-main-panel, message-content, .model-response-text") || b);
          addTurn(isUser ? "User" : "Gemini", target);
        });
      } else if (host.includes("aistudio.google.com")) {
        platform = "AI Studio";
        document.querySelectorAll("ms-chat-turn").forEach((b) => {
          const isUser = Boolean(b.querySelector("[data-turn-role='User'], .user-prompt-container"));
          addTurn(isUser ? "User" : "Model", b.querySelector(".turn-content, .model-prompt-container, .user-prompt-container") || b);
        });
      } else if (host.includes("chatgpt.com") || host.includes("chat.openai.com")) {
        platform = "ChatGPT";
        document.querySelectorAll("[data-message-author-role]").forEach((el) => {
          addTurn(el.getAttribute("data-message-author-role") === "user" ? "User" : "ChatGPT", el);
        });
      } else if (host.includes("claude.ai")) {
        platform = "Claude";
        document.querySelectorAll("[data-testid='user-message'], .font-claude-message, .font-claude-response").forEach((el) => {
          const isUser = el.getAttribute("data-testid") === "user-message";
          addTurn(isUser ? "User" : "Claude", el);
        });
      } else if (host.includes("perplexity.ai")) {
        platform = "Perplexity";
        document.querySelectorAll("main h1, .prose").forEach((el) => {
          addTurn(el.tagName === "H1" ? "User" : "Perplexity", el);
        });
      } else if (host.includes("deepseek.com")) {
        platform = "DeepSeek";
        document.querySelectorAll(".ds-markdown, [class*='fbb737a4']").forEach((el) => {
          addTurn(el.classList.contains("ds-markdown") ? "DeepSeek" : "User", el);
        });
      } else if (host.includes("grok.com") || host.includes("x.com")) {
        platform = "Grok";
        document.querySelectorAll(".message-bubble, [data-testid='message-text']").forEach((el, i) => {
          addTurn(i % 2 === 0 ? "User" : "Grok", el);
        });
      } else if (host.includes("notebooklm.google.com")) {
        platform = "NotebookLM";
        document.querySelectorAll("chat-message, .chat-message-pair, .message-text-content").forEach((el, i) => {
          addTurn(i % 2 === 0 ? "User" : "NotebookLM", el);
        });
      } else if (host.includes("qwen") || host.includes("tongyi") || host.includes("kimi") || host.includes("poe.com")) {
        platform = host.split(".")[0].toUpperCase();
        document.querySelectorAll("[class*='markdown'], [class*='message'], [class*='chat-item']").forEach((el, i) => {
          if (el.innerText.trim().length > 4) addTurn(i % 2 === 0 ? "User" : platform, el);
        });
      }

      if (!turns.length) {
        const sel = window.getSelection()?.toString()?.trim();
        const fallback = sel || nodeToMd(document.querySelector("article, main") || document.body).replace(/\n{3,}/g, "\n\n").trim().slice(0, 40000);
        if (fallback) turns.push({ role: sel ? "Selection" : "Page", md: fallback });
      }

      const safeName = title.replace(/[\\/:*?"<>|#^\[\]]/g, "_").slice(0, 80) || "AI_Export";
      return { platform, title, url, safeName, turns };
    }
  });
  return result;
}

function getSelectedTurns() {
  if (!extracted) return [];
  const checks = Array.from(turnsList.querySelectorAll("input[type='checkbox']"));
  return extracted.turns.filter((_, i) => checks[i]?.checked);
}

function buildMarkdown(selected) {
  const now = new Date().toLocaleString("zh-HK", { hour12: false });
  const tagList = tagsEl.value.split(",").map((s) => s.trim()).filter(Boolean);
  const tagsYaml = tagList.length ? `tags:\n${tagList.map((t) => `  - ${t}`).join("\n")}\n` : "";
  const body = selected.map((t) => `## ${t.role === "User" ? "🧑 User" : `🤖 ${t.role}`}\n\n${t.md}`).join("\n\n---\n\n");
  return `---\ntitle: "${extracted.title.replace(/"/g, '\\"')}"\nplatform: "${extracted.platform}"\nsource: "${extracted.url}"\ncreated: "${now}"\n${tagsYaml}---\n\n# ${extracted.title}\n\n> 來源：[${extracted.url}](${extracted.url}) · 平台：${extracted.platform}\n\n${body}\n`;
}

function downloadFile(content, filename, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

document.getElementById("selAll").addEventListener("click", () => {
  turnsList.querySelectorAll("input[type='checkbox']").forEach((c) => { c.checked = true; });
});
document.getElementById("selNone").addEventListener("click", () => {
  turnsList.querySelectorAll("input[type='checkbox']").forEach((c) => { c.checked = false; });
});

document.getElementById("btnObs").addEventListener("click", async () => {
  savePrefs();
  const sel = getSelectedTurns();
  if (!sel.length) return toast("請至少勾選 1 段對話");
  const md = buildMarkdown(sel);
  const v = vaultEl.value.trim();
  const f = folderEl.value.trim().replace(/^\/+|\/+$/g, "");
  const fullName = f ? `${f}/${extracted.safeName}` : extracted.safeName;
  const vaultParam = v ? `vault=${encodeURIComponent(v)}&` : "";
  const uri = `obsidian://new?${vaultParam}name=${encodeURIComponent(fullName)}&content=${encodeURIComponent(md)}`;
  if (uri.length > 60000) {
    downloadFile(md, `${extracted.safeName}.md`, "text/markdown;charset=utf-8");
    return toast("⚠️ 內容過長，已自動下載 .md 避免截斷！");
  }
  await chrome.tabs.create({ url: uri, active: false });
  toast("✅ 已寫入 Obsidian！");
});

document.getElementById("btnPdf").addEventListener("click", async () => {
  const sel = getSelectedTurns();
  if (!sel.length) return toast("請至少勾選 1 段對話");
  await chrome.storage.local.set({
    aiExportPrintPayload: {
      title: extracted.title,
      platform: extracted.platform,
      url: extracted.url,
      safeName: extracted.safeName,
      created: new Date().toLocaleString("zh-HK", { hour12: false }),
      turns: sel,
      rawMd: buildMarkdown(sel)
    }
  });
  await chrome.tabs.create({ url: chrome.runtime.getURL("print.html") });
});

document.getElementById("btnMd").addEventListener("click", () => {
  const sel = getSelectedTurns();
  if (!sel.length) return toast("請至少勾選 1 段對話");
  downloadFile(buildMarkdown(sel), `${extracted.safeName}.md`, "text/markdown;charset=utf-8");
  toast("💾 已下載 .md 檔案！");
});

document.getElementById("btnJson").addEventListener("click", () => {
  const sel = getSelectedTurns();
  if (!sel.length) return toast("請至少勾選 1 段對話");
  const payload = {
    title: extracted.title,
    platform: extracted.platform,
    source: extracted.url,
    exported_at: new Date().toISOString(),
    turns: sel
  };
  downloadFile(JSON.stringify(payload, null, 2), `${extracted.safeName}.json`, "application/json;charset=utf-8");
  toast("🧾 已下載 .json 檔案！");
});

document.getElementById("btnCopy").addEventListener("click", async () => {
  const sel = getSelectedTurns();
  if (!sel.length) return toast("請至少勾選 1 段對話");
  await navigator.clipboard.writeText(buildMarkdown(sel));
  toast("📋 已複製 Markdown！");
});

document.addEventListener("DOMContentLoaded", async () => {
  const prefs = await chrome.storage.local.get(["g2o_vault", "g2o_folder", "g2o_tags"]);
  if (prefs.g2o_vault) vaultEl.value = prefs.g2o_vault;
  if (prefs.g2o_folder) folderEl.value = prefs.g2o_folder;
  if (prefs.g2o_tags) tagsEl.value = prefs.g2o_tags;

  const [active] = await chrome.tabs.query({ active: true, currentWindow: true });
  tab = active || null;
  try {
    extracted = await runExtraction();
    if (!extracted || !extracted.turns.length) {
      platformBadge.textContent = "無內容";
      turnsList.textContent = "此頁面未偵測到對話內容。";
      return;
    }
    platformBadge.textContent = extracted.platform;
    countLabel.textContent = `${extracted.turns.length} 段`;
    turnsList.innerHTML = "";
    extracted.turns.forEach((t, idx) => {
      const label = document.createElement("label");
      label.className = "turn-item";
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.checked = true;
      cb.dataset.idx = idx;
      const span = document.createElement("span");
      span.className = "turn-text";
      const roleSpan = document.createElement("span");
      roleSpan.className = "turn-role";
      roleSpan.textContent = `[${t.role}]`;
      span.appendChild(roleSpan);
      span.appendChild(document.createTextNode(t.md.replace(/\s+/g, " ").slice(0, 70)));
      label.appendChild(cb);
      label.appendChild(span);
      turnsList.appendChild(label);
    });
  } catch (_) {
    platformBadge.textContent = "系統頁面";
    turnsList.textContent = "請喺 AI 對話或一般網頁上使用。";
  }
});
