let tab = null;
let extracted = null;
const vaultEl = document.getElementById("vault");
const folderEl = document.getElementById("folder");
const tagsEl = document.getElementById("tags");
const restKeyEl = document.getElementById("restKey");
const restPortEl = document.getElementById("restPort");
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
    g2o_tags: tagsEl.value.trim(),
    g2o_rest_key: restKeyEl.value.trim(),
    g2o_rest_port: restPortEl.value.trim()
  });
}
[vaultEl, folderEl, tagsEl, restKeyEl, restPortEl].forEach((el) => el.addEventListener("change", savePrefs));

// 在頁面內按需執行（執行完即釋放，唔會常駐）：偵測平台 → 抽取對話 → 轉 Markdown
async function runExtraction() {
  if (!tab) return null;
  const [{ result }] = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: () => {
      const BLOCK = new Set(["div", "section", "article", "main", "header", "aside", "figure", "figcaption", "details", "summary", "dl", "dt", "dd", "center", "form", "fieldset", "address"]);
      const SKIP = new Set(["button", "svg", "style", "script", "noscript", "template", "iframe", "canvas", "video", "audio", "select", "input", "textarea", "mat-icon", "model-thoughts-toggle", "model-thoughts", "ms-thought-chunk", "message-actions", "tts-control", "source-footnote", "sources-carousel-inline", "nav", "footer", "base-feedback-form", "follow-up", "sensitive-memories-banner", "thinking-overlay", "election-info-disclaimer", "finance-info-disclaimer", "gem-popover", "mat-menu", "gem-icon", "gem-icon-button"]);
      const MAX_DEPTH = 150;

      function isHidden(node) {
        if (node.hidden) return true;
        const cl = node.classList;
        if (node.getAttribute("aria-hidden") === "true" && !cl.contains("katex")) return true;
        return cl.contains("sr-only") || cl.contains("cdk-visually-hidden") || cl.contains("visually-hidden");
      }

      function codeLang(wrapper, codeEl) {
        const clsOf = (el) => (typeof el.className === "string" ? el.className : "");
        for (const el of [codeEl, wrapper]) {
          const m = clsOf(el).match(/(?:language|lang)-([a-z0-9#+_-]+)/i);
          if (m) return m[1].toLowerCase();
        }
        const dl = wrapper.getAttribute("data-language") || codeEl.getAttribute("data-language");
        if (dl) return dl.toLowerCase().replace(/[^a-z0-9#+_-]/g, "");
        for (const h of wrapper.querySelectorAll(".code-block-decoration span, .language-label, [class*='lang']")) {
          if (h === codeEl || h.contains(codeEl) || codeEl.contains(h)) continue;
          const t = (h.textContent || "").trim();
          if (t && t.length < 20 && /^[A-Za-z0-9#+._ -]+$/.test(t) && !/^(copy|copied|code|edit|run|download)/i.test(t)) {
            return t.toLowerCase().replace(/\s+/g, "");
          }
        }
        return "";
      }

      function nodeToMd(node, listDepth = 0, depth = 0) {
        if (!node || depth > MAX_DEPTH) return "";
        if (node.nodeType === Node.TEXT_NODE) return node.textContent.replace(/ /g, " ");
        if (node.nodeType !== Node.ELEMENT_NODE) return "";
        const tag = node.tagName.toLowerCase();
        const cl = node.classList;

        // Math (KaTeX / Gemini data-math / MathJax-annotated)
        if (cl.contains("katex-display") || cl.contains("math-block") || cl.contains("math-inline") || cl.contains("katex")) {
          const ann = node.querySelector('annotation[encoding="application/x-tex"]');
          const tex = (node.getAttribute("data-math") || (ann && ann.textContent) || "").trim();
          if (tex) {
            const display = cl.contains("katex-display") || cl.contains("math-block");
            return display ? `\n$$\n${tex}\n$$\n\n` : `$${tex}$`;
          }
        }

        // 互動內容（Gemini Canvas / 圖表 / mini-app）活喺 cross-origin iframe，
        // 任何匯出工具都讀唔到內容。留個佔位，好過靜默丟失一整段。
        if (tag === "mini-app" || tag === "web-preview") {
          if (!node.querySelector("iframe")) return "";
          return "\n> [!info] Gemini 互動內容（Canvas／圖表）\n> 內容喺 cross-origin iframe，匯出工具讀唔到。原件請用 Gemini 內建分享／匯出。\n\n";
        }

        if (SKIP.has(tag) || isHidden(node)) return "";

        if (tag === "pre" || tag === "code-block") {
          const codeEl = node.querySelector("code") || node;
          const lang = codeLang(node, codeEl);
          const text = codeEl.textContent.replace(/\n$/, "");
          const fence = text.includes("```") ? "````" : "```";
          return `\n${fence}${lang}\n${text}\n${fence}\n\n`;
        }
        if (tag === "code") return node.textContent ? `\`${node.textContent}\`` : "";

        if (tag === "table") {
          const rows = Array.from(node.querySelectorAll("tr"));
          if (!rows.length) return "";
          const cellsOf = (tr) => Array.from(tr.children).filter((c) => /^(td|th)$/i.test(c.tagName));
          const cols = Math.max(1, ...rows.map((r) => cellsOf(r).length));
          const lines = rows.map((tr) => {
            const cells = cellsOf(tr).map((c) => nodeToMd(c, 0, depth + 1).replace(/\n+/g, " ").trim().replace(/\|/g, "\\|"));
            while (cells.length < cols) cells.push("");
            return `| ${cells.join(" | ")} |`;
          });
          lines.splice(1, 0, `| ${Array(cols).fill("---").join(" | ")} |`);
          return `\n${lines.join("\n")}\n\n`;
        }

        const children = () => Array.from(node.childNodes).map((c) => nodeToMd(c, listDepth, depth + 1)).join("");
        const liText = (li) => Array.from(li.childNodes).map((c) => nodeToMd(c, listDepth + 1, depth + 1)).join("").trim().replace(/\n{2,}/g, "\n");
        const pad = "    ".repeat(listDepth);

        switch (tag) {
          case "h1": case "h2": case "h3": case "h4": case "h5": case "h6": {
            const t = children().trim().replace(/\n+/g, " ");
            return t ? `\n${"#".repeat(Number(tag[1]))} ${t}\n\n` : "";
          }
          case "p": { const t = children().trim(); return t ? `${t}\n\n` : ""; }
          case "br": return "\n";
          case "hr": return "\n---\n\n";
          case "strong": case "b": { const t = children().trim(); return t ? `**${t}**` : ""; }
          case "em": case "i": { const t = children().trim(); return t ? `*${t}*` : ""; }
          case "del": case "s": { const t = children().trim(); return t ? `~~${t}~~` : ""; }
          case "img": {
            const src = node.getAttribute("src") || "";
            return /^https?:/i.test(src) ? `![${(node.getAttribute("alt") || "").replace(/[\[\]]/g, "")}](${src})` : "";
          }
          case "a": {
            const h = node.href || node.getAttribute("href") || "";
            const t = children().trim();
            return /^https?:/i.test(h) && t ? `[${t}](${h})` : t;
          }
          case "blockquote": { const t = children().trim(); return t ? `\n> ${t.replace(/\n/g, "\n> ")}\n\n` : ""; }
          case "ul": {
            const items = Array.from(node.children).filter((c) => c.tagName && c.tagName.toLowerCase() === "li").map((li) => `${pad}- ${liText(li)}`);
            return items.length ? `\n${items.join("\n")}\n\n` : "";
          }
          case "ol": {
            const start = Number(node.getAttribute("start")) || 1;
            const items = Array.from(node.children).filter((c) => c.tagName && c.tagName.toLowerCase() === "li").map((li, i) => `${pad}${start + i}. ${liText(li)}`);
            return items.length ? `\n${items.join("\n")}\n\n` : "";
          }
          default: {
            const c = children();
            return BLOCK.has(tag) && c.trim() ? `${c.replace(/\n*$/, "")}\n` : c;
          }
        }
      }
      const host = location.hostname.toLowerCase();
      const url = location.href;
      const is = (...ds) => ds.some((d) => host === d || host.endsWith("." + d));
      const title = (document.title || "AI Conversation")
        .replace(/\s*[-|–—·]\s*(Google Gemini|Gemini|ChatGPT|Claude|Perplexity|DeepSeek|Grok|Google AI Studio|NotebookLM|Kimi|Poe)\s*$/i, "")
        .replace(/^\(\d+\)\s*/, "")
        .trim() || "AI Conversation";
      const turns = [];
      let platform = "Web Page";

      const pickTop = (els) => els.filter((el) => !els.some((o) => o !== el && o.contains(el)));
      const addTurn = (role, el) => {
        try {
          const md = nodeToMd(el).replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
          if (md) turns.push({ role, md });
        } catch (_) { /* 單段失敗唔影響其他段落 */ }
      };
      const collect = (selector, roleFn) => {
        pickTop(Array.from(document.querySelectorAll(selector))).forEach((el, i) => addTurn(roleFn(el, i), el));
      };
      const looksUser = (el) => /(^|[\s_-])user([\s_-]|$)|human|query|prompt/i.test(typeof el.className === "string" ? el.className : "");

      if (is("gemini.google.com")) {
        platform = "Gemini";
        collect("user-query, model-response", (el) => (el.tagName.toLowerCase() === "user-query" ? "User" : "Gemini"));
        if (!turns.length) collect(".query-text, .markdown-main-panel, message-content", (el) => (el.matches(".query-text") ? "User" : "Gemini"));
      } else if (is("aistudio.google.com")) {
        platform = "AI Studio";
        collect("ms-chat-turn", (el) => {
          const r = (el.getAttribute("data-turn-role") || "").toLowerCase();
          if (r) return r === "user" ? "User" : "Model";
          return (looksUser(el) || el.querySelector("[data-turn-role='User'], .user-prompt-container")) ? "User" : "Model";
        });
      } else if (is("chatgpt.com", "chat.openai.com")) {
        platform = "ChatGPT";
        collect("[data-message-author-role]", (el) => (el.getAttribute("data-message-author-role") === "user" ? "User" : "ChatGPT"));
        if (!turns.length) collect("[data-turn]", (el) => (el.getAttribute("data-turn") === "user" ? "User" : "ChatGPT"));
        if (!turns.length) collect("article[data-testid^='conversation-turn']", (el, i) => (i % 2 === 0 ? "User" : "ChatGPT"));
      } else if (is("claude.ai")) {
        platform = "Claude";
        collect(
          "[data-testid='user-message'], .font-user-message, .font-claude-response, .font-claude-message, [data-testid='assistant-message'], [data-is-streaming] .standard-markdown",
          (el) => (el.matches("[data-testid='user-message'], .font-user-message") ? "User" : "Claude")
        );
      } else if (is("perplexity.ai")) {
        platform = "Perplexity";
        collect("main h1, [id^='markdown-content'], .prose", (el) => (el.tagName === "H1" ? "User" : "Perplexity"));
      } else if (is("deepseek.com")) {
        platform = "DeepSeek";
        collect(".ds-markdown, [class*='fbb737a4']", (el) => (el.classList.contains("ds-markdown") ? "DeepSeek" : "User"));
      } else if (is("grok.com") || (is("x.com") && location.pathname.startsWith("/i/grok"))) {
        platform = "Grok";
        collect(".message-bubble, [data-testid='message-text']", (el, i) => (el.closest("[class*='items-end'], [class*='justify-end']") ? "User" : (i % 2 === 0 ? "User" : "Grok")));
      } else if (is("notebooklm.google.com")) {
        platform = "NotebookLM";
        collect("chat-message, .chat-message-pair, .message-text-content", (el, i) => (looksUser(el) ? "User" : (i % 2 === 0 ? "User" : "NotebookLM")));
      } else if (is("copilot.microsoft.com", "chat.mistral.ai", "poe.com", "kimi.com", "kimi.moonshot.cn", "chat.qwen.ai", "qwen.ai", "tongyi.com", "qianwen.com", "yuanbao.tencent.com", "doubao.com")) {
        platform = host.replace(/^(www|chat)\./, "").split(".")[0].toUpperCase();
        collect("[class*='markdown'], [class*='message'], [class*='chat-item']", (el, i) => (looksUser(el) ? "User" : (i % 2 === 0 ? "User" : platform)));
      }

      if (!turns.length) {
        const s = window.getSelection();
        let selMd = "";
        if (s && !s.isCollapsed) {
          const wrap = document.createElement("div");
          for (let i = 0; i < s.rangeCount; i++) wrap.appendChild(s.getRangeAt(i).cloneContents());
          selMd = nodeToMd(wrap).replace(/\n{3,}/g, "\n\n").trim();
        }
        const fallback = selMd || nodeToMd(document.querySelector("article, main") || document.body).replace(/\n{3,}/g, "\n\n").trim().slice(0, 60000);
        if (fallback) turns.push({ role: selMd ? "Selection" : "Page", md: fallback });
      }

      const safeName = title.replace(/[\\/:*?"<>|#^\[\]]/g, "_").replace(/\s+/g, " ").replace(/^\.+|\.+$/g, "").slice(0, 80) || "AI_Export";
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

const yq = (s) => String(s).replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\s*\n\s*/g, " ");

function buildMarkdown(selected) {
  const now = new Date().toLocaleString("zh-HK", { hour12: false });
  const tagList = tagsEl.value.split(",").map((s) => s.trim().replace(/^#+/, "").replace(/\s+/g, "-")).filter(Boolean);
  const tagsYaml = tagList.length ? `tags:\n${tagList.map((t) => `  - ${t}`).join("\n")}\n` : "";
  const body = selected.map((t) => `## ${t.role === "User" ? "🧑 User" : `🤖 ${t.role}`}\n\n${t.md}`).join("\n\n---\n\n");
  return `---\ntitle: "${yq(extracted.title)}"\nplatform: "${yq(extracted.platform)}"\nsource: "${yq(extracted.url)}"\ncreated: "${now}"\n${tagsYaml}---\n\n# ${extracted.title}\n\n> 來源：[${extracted.url}](${extracted.url}) · 平台：${extracted.platform}\n\n${body}\n`;
}

function downloadFile(content, filename, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

// 剪貼簿：優先 Clipboard API，WebKit 手勢失效時退回 execCommand
async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (_) {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.cssText = "position:fixed;opacity:0;top:0;left:0";
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand("copy"); } catch (_) { ok = false; }
    ta.remove();
    return ok;
  }
}

document.getElementById("selAll").addEventListener("click", () => {
  turnsList.querySelectorAll("input[type='checkbox']").forEach((c) => { c.checked = true; });
});
document.getElementById("selNone").addEventListener("click", () => {
  turnsList.querySelectorAll("input[type='checkbox']").forEach((c) => { c.checked = false; });
});

// Obsidian Local REST API：popup 本身就係 extension page，fetch 帶 extension origin，
// 所以冇 Private Network Access preflight 問題，亦冇 obsidian:// 嘅 URI 長度上限。
// 用 optional_host_permissions 按需索取，popup 一關即釋放 —— 維持 0 常駐 RAM。
async function putToRestApi(md, fullName, key, port) {
  if (!chrome.permissions || !chrome.permissions.request) return { ok: false, why: "此瀏覽器唔支援按需權限" };
  let granted = false;
  try {
    granted = await new Promise((res) =>
      chrome.permissions.request({ origins: ["http://127.0.0.1/*"] }, (ok) => res(!!ok)));
  } catch (_) { granted = false; }
  if (!granted) return { ok: false, why: "未授權 127.0.0.1" };

  const path = /\.md$/i.test(fullName) ? fullName : fullName + ".md";
  const encPath = path.split("/").filter(Boolean).map(encodeURIComponent).join("/");
  try {
    const res = await fetch(`http://127.0.0.1:${port}/vault/${encPath}`, {
      method: "PUT",
      headers: { "Authorization": "Bearer " + key, "Content-Type": "text/markdown; charset=utf-8" },
      body: md
    });
    if (!res.ok) return { ok: false, why: res.status === 401 ? "API key 唔對" : "HTTP " + res.status };
    return { ok: true };
  } catch (_) {
    return { ok: false, why: "連唔上，Obsidian 未開或未啟用 HTTP server" };
  }
}

document.getElementById("btnObs").addEventListener("click", async () => {
  savePrefs();
  const sel = getSelectedTurns();
  if (!sel.length) return toast("請至少勾選 1 段對話");
  const md = buildMarkdown(sel);
  const v = vaultEl.value.trim();
  const f = folderEl.value.trim().replace(/^\/+|\/+$/g, "");
  const fullName = f ? `${f}/${extracted.safeName}` : extracted.safeName;
  const key = restKeyEl.value.trim();
  const port = (restPortEl.value.trim().replace(/\D/g, "")) || "27123";

  // ① Local REST API（無長度上限）
  if (key) {
    const r = await putToRestApi(md, fullName, key, port);
    if (r.ok) return toast("✅ 已直寫入 Vault（REST API）");
    toast("⚠️ REST 唔得（" + r.why + "），改用 obsidian:// …");
  }

  // ② obsidian:// URI（中文 percent-encoding 約脹 7.4 倍，所以設 60k 上限）
  const vaultParam = v ? `vault=${encodeURIComponent(v)}&` : "";
  const uri = `obsidian://new?${vaultParam}name=${encodeURIComponent(fullName)}&content=${encodeURIComponent(md)}`;
  if (uri.length <= 60000) {
    try {
      await chrome.tabs.create({ url: uri, active: false });
      return toast("✅ 已寫入 Obsidian！");
    } catch (_) { /* 落去 ③ */ }
  }

  // ③ 下載 .md
  downloadFile(md, `${extracted.safeName}.md`, "text/markdown;charset=utf-8");
  toast(key ? "⚠️ REST 同 obsidian:// 都唔得，已下載 .md" : "⚠️ 內容過長，已自動下載 .md 避免截斷！");
});

document.getElementById("btnPdf").addEventListener("click", async () => {
  const sel = getSelectedTurns();
  if (!sel.length) return toast("請至少勾選 1 段對話");
  try {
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
  } catch (_) { toast("內容太大，請改用 .md 匯出"); }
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
  toast((await copyText(buildMarkdown(sel))) ? "📋 已複製 Markdown！" : "複製失敗，請改用下載 .md");
});

document.addEventListener("DOMContentLoaded", async () => {
  const prefs = await chrome.storage.local.get(["g2o_vault", "g2o_folder", "g2o_tags", "g2o_rest_key", "g2o_rest_port"]);
  if (prefs.g2o_vault) vaultEl.value = prefs.g2o_vault;
  if (prefs.g2o_folder) folderEl.value = prefs.g2o_folder;
  if (prefs.g2o_tags) tagsEl.value = prefs.g2o_tags;
  if (prefs.g2o_rest_key) restKeyEl.value = prefs.g2o_rest_key;
  if (prefs.g2o_rest_port) restPortEl.value = prefs.g2o_rest_port;

  const [active] = await chrome.tabs.query({ active: true, currentWindow: true });
  tab = active || null;
  try {
    extracted = await runExtraction();
    if (!extracted || !extracted.turns.length) {
      platformBadge.textContent = "無內容";
      turnsList.textContent = "此頁面未偵測到對話內容。如對話好長，請先向上捲動令舊訊息載入再試。";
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
