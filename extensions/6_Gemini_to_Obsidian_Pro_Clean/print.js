function esc(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// 只接受 http(s) 連結，並已轉義引號，避免屬性注入
function inline(raw) {
  return esc(raw)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>")
    .replace(/~~([^~]+)~~/g, "<del>$1</del>")
    .replace(/!?\[([^\]]*)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
}

function mdToSafeHtml(md) {
  const blocks = [];
  const text = md.replace(/(`{3,})([a-zA-Z0-9#+_-]*)\n([\s\S]*?)\1/g, (_, _f, _lang, code) => {
    blocks.push(`<pre><code>${esc(code.replace(/\n$/, ""))}</code></pre>`);
    return `@@CODEBLOCK_${blocks.length - 1}@@`;
  });

  const lines = text.split("\n");
  const out = [];
  let inTable = false;
  let quote = [];
  const listStack = []; // [{ type: "ul" | "ol", indent }]

  const closeTable = () => { if (inTable) { out.push("</tbody></table>"); inTable = false; } };
  const closeQuote = () => { if (quote.length) { out.push(`<blockquote>${quote.map(inline).join("<br>")}</blockquote>`); quote = []; } };
  const closeLists = (toIndent = -1) => {
    while (listStack.length && listStack[listStack.length - 1].indent > toIndent) {
      out.push(`</li></${listStack.pop().type}>`);
    }
  };
  const flushAll = () => { closeTable(); closeQuote(); closeLists(); };

  for (const line of lines) {
    const cb = line.match(/^@@CODEBLOCK_(\d+)@@$/);
    if (cb) { flushAll(); out.push(blocks[Number(cb[1])]); continue; }

    const li = line.match(/^(\s*)([-*+]|\d+\.)\s+(.*)$/);
    if (li) {
      closeTable(); closeQuote();
      const indent = li[1].replace(/\t/g, "    ").length;
      const type = /\d/.test(li[2]) ? "ol" : "ul";
      const top = listStack[listStack.length - 1];
      if (!top || indent > top.indent) {
        out.push(`<${type}><li>${inline(li[3])}`);
        listStack.push({ type, indent });
      } else {
        closeLists(indent);
        const cur = listStack[listStack.length - 1];
        if (cur && cur.indent === indent) {
          out.push(`</li><li>${inline(li[3])}`);
        } else {
          out.push(`<${type}><li>${inline(li[3])}`);
          listStack.push({ type, indent });
        }
      }
      continue;
    }
    closeLists();

    if (/^\s*\|.*\|\s*$/.test(line)) {
      closeQuote();
      const cells = line.trim().slice(1, -1).replace(/\\\|/g, "\u0000").split("|").map((c) => c.trim().replace(/\u0000/g, "|"));
      if (cells.every((c) => /^:?-{2,}:?$/.test(c))) continue;
      if (!inTable) {
        out.push(`<table><thead><tr>${cells.map((c) => `<th>${inline(c)}</th>`).join("")}</tr></thead><tbody>`);
        inTable = true;
      } else {
        out.push(`<tr>${cells.map((c) => `<td>${inline(c)}</td>`).join("")}</tr>`);
      }
      continue;
    }
    closeTable();

    if (/^> ?/.test(line)) { quote.push(line.replace(/^> ?/, "")); continue; }
    closeQuote();

    const h = line.match(/^(#{1,6}) +(.*)$/);
    if (h) out.push(`<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`);
    else if (/^\s*(-{3,}|\*{3,})\s*$/.test(line)) out.push("<hr>");
    else if (line.trim() === "") out.push("");
    else out.push(`<p>${inline(line)}</p>`);
  }
  flushAll();
  return out.join("\n").replace(/@@CODEBLOCK_(\d+)@@/g, (_, idx) => blocks[Number(idx)]);
}

function downloadMd(data) {
  const blob = new Blob([data.rawMd], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${data.safeName}.md`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

document.addEventListener("DOMContentLoaded", async () => {
  const container = document.getElementById("content");
  const { aiExportPrintPayload: data } = await chrome.storage.local.get("aiExportPrintPayload");
  if (!data) {
    container.textContent = "未搵到匯出資料，請返回 AI 對話頁面重新撳「匯出 PDF」。";
    return;
  }
  document.title = data.title;
  document.getElementById("docTitle").textContent = data.title;
  document.getElementById("docMeta").textContent = `平台：${data.platform} · 匯出時間：${data.created} · 來源：${data.url}`;

  data.turns.forEach((t) => {
    const div = document.createElement("div");
    div.className = `turn ${t.role === "User" ? "user" : "ai"}`;
    const head = document.createElement("div");
    head.className = "turn-head";
    head.textContent = t.role === "User" ? "🧑 User" : `🤖 ${t.role}`;
    const body = document.createElement("div");
    body.className = "turn-body";
    body.innerHTML = mdToSafeHtml(t.md);
    div.appendChild(head);
    div.appendChild(body);
    container.appendChild(div);
  });

  document.getElementById("btnPrint").addEventListener("click", () => window.print());
  document.getElementById("btnDlMd").addEventListener("click", () => downloadMd(data));
});
