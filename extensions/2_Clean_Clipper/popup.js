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

// 按需喺頁面內執行（完即釋放）：選取內容 / AI 對話 / 網頁全文 → 乾淨 Markdown
async function extractMarkdown() {
  if (!tab) throw new Error("no tab");
  const [{ result }] = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: () => {
      const BLOCK = new Set(["div", "section", "article", "main", "header", "aside", "figure", "figcaption", "details", "summary", "dl", "dt", "dd", "center", "form", "fieldset", "address"]);
      const SKIP = new Set(["button", "svg", "style", "script", "noscript", "template", "iframe", "canvas", "video", "audio", "select", "input", "textarea", "mat-icon", "model-thoughts-toggle", "model-thoughts", "ms-thought-chunk", "message-actions", "tts-control", "source-footnote", "sources-carousel-inline", "nav", "footer"]);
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
      const is = (...ds) => ds.some((d) => host === d || host.endsWith("." + d));
      const title = (document.title || "").trim() || host || "Untitled";
      const url = location.href;
      const now = new Date().toLocaleString("zh-HK", { hour12: false });
      const yq = (s) => String(s).replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\s*\n\s*/g, " ");
      const clean = (s) => s.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
      const pickTop = (els) => els.filter((el) => !els.some((o) => o !== el && o.contains(el)));
      const turnsMd = (selector, roleFn) =>
        pickTop(Array.from(document.querySelectorAll(selector)))
          .map((el, i) => {
            const md = clean(nodeToMd(el));
            return md ? `### ${roleFn(el, i)}\n\n${md}` : "";
          })
          .filter(Boolean)
          .join("\n\n---\n\n");

      let mode = "網頁全文";
      let body = "";

      const sel = window.getSelection();
      if (sel && !sel.isCollapsed) {
        const wrap = document.createElement("div");
        for (let i = 0; i < sel.rangeCount; i++) wrap.appendChild(sel.getRangeAt(i).cloneContents());
        body = clean(nodeToMd(wrap));
        if (body) mode = "已選取文字";
      }

      if (!body) {
        if (is("gemini.google.com")) {
          mode = "Gemini 對話";
          body = turnsMd("user-query, model-response", (el) => (el.tagName.toLowerCase() === "user-query" ? "🧑 User" : "🤖 Gemini"));
        } else if (is("perplexity.ai")) {
          mode = "Perplexity 對話";
          body = turnsMd("main h1, [id^='markdown-content'], .prose", (el) => (el.tagName === "H1" ? "🧑 User" : "🤖 Perplexity"));
        } else if (is("chatgpt.com", "chat.openai.com")) {
          mode = "ChatGPT 對話";
          body = turnsMd("[data-message-author-role]", (el) => (el.getAttribute("data-message-author-role") === "user" ? "🧑 User" : "🤖 ChatGPT"));
        } else if (is("claude.ai")) {
          mode = "Claude 對話";
          body = turnsMd(
            "[data-testid='user-message'], .font-user-message, .font-claude-response, .font-claude-message, [data-testid='assistant-message'], [data-is-streaming] .standard-markdown",
            (el) => (el.matches("[data-testid='user-message'], .font-user-message") ? "🧑 User" : "🤖 Claude")
          );
        }
      }

      if (!body) {
        mode = "網頁全文";
        const root = document.querySelector("article, main, [role='main']") || document.body;
        body = clean(nodeToMd(root)).slice(0, 60000);
      }

      const md = `---\ntitle: "${yq(title)}"\nsource: "${yq(url)}"\ncreated: "${now}"\n---\n\n# ${title}\n\n> 來源：[${url}](${url})\n\n${body}\n`;
      const filename = title.replace(/[\\/:*?"<>|#^\[\]]/g, "_").replace(/\s+/g, " ").replace(/^\.+|\.+$/g, "").slice(0, 80) || "Clipped_Note";
      return { md, filename, mode };
    }
  });
  modeText.textContent = result.mode;
  previewEl.textContent = result.md.slice(0, 350) + (result.md.length > 350 ? "..." : "");
  return result;
}

function downloadMd(md, filename) {
  const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${filename}.md`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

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

document.getElementById("btnObs").addEventListener("click", async () => {
  savePrefs();
  try {
    const { md, filename } = await extractMarkdown();
    const v = vaultEl.value.trim();
    const f = folderEl.value.trim().replace(/^\/+|\/+$/g, "");
    const fullName = f ? `${f}/${filename}` : filename;
    const vaultParam = v ? `vault=${encodeURIComponent(v)}&` : "";
    const uri = `obsidian://new?${vaultParam}name=${encodeURIComponent(fullName)}&content=${encodeURIComponent(md)}`;
    if (uri.length > 60000) {
      downloadMd(md, filename);
      return toast("⚠️ 內容過長，已自動下載 .md 避免截斷！");
    }
    await chrome.tabs.create({ url: uri, active: false });
    toast("✅ 已傳送至 Obsidian！");
  } catch (_) { toast("無法提取此頁面（系統頁面唔支援）"); }
});

document.getElementById("btnDl").addEventListener("click", async () => {
  try {
    const { md, filename } = await extractMarkdown();
    downloadMd(md, filename);
    toast("💾 已下載 .md 檔案！");
  } catch (_) { toast("無法下載此頁面（系統頁面唔支援）"); }
});

document.getElementById("btnCopy").addEventListener("click", async () => {
  try {
    const { md } = await extractMarkdown();
    toast((await copyText(md)) ? "📋 已複製 Markdown 到剪貼簿！" : "複製失敗，請改用下載 .md");
  } catch (_) { toast("複製失敗（系統頁面唔支援）"); }
});

document.addEventListener("DOMContentLoaded", async () => {
  const saved = await chrome.storage.local.get(["vault", "folder"]);
  if (saved.vault) vaultEl.value = saved.vault;
  if (saved.folder) folderEl.value = saved.folder;
  const [active] = await chrome.tabs.query({ active: true, currentWindow: true });
  tab = active || null;
  if (tab?.url) {
    let h = "";
    try { h = new URL(tab.url).hostname; } catch (_) { h = ""; }
    if (h.includes("gemini")) modeText.textContent = "Gemini 對話";
    else if (h.includes("perplexity")) modeText.textContent = "Perplexity 對話";
    else if (h.includes("chatgpt") || h.includes("openai")) modeText.textContent = "ChatGPT 對話";
    else if (h.includes("claude")) modeText.textContent = "Claude 對話";
    else modeText.textContent = "一般網頁 / 選取文字";
  }
});
