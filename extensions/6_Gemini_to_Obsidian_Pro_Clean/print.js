function esc(str) {
  return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function mdToSafeHtml(md) {
  const blocks = [];
  let text = md.replace(/```([a-zA-Z0-9#+-]*)\n([\s\S]*?)```/g, (_, _lang, code) => {
    const idx = blocks.length;
    blocks.push(`<pre><code>${esc(code)}</code></pre>`);
    return `@@CODEBLOCK_${idx}@@`;
  });

  const lines = text.split("\n");
  const out = [];
  let inTable = false;

  const inline = (s) => esc(s)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*]+)\*/g, "<em>$1</em>")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, '<a href="$2" target="_blank">$1</a>');

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const cb = line.match(/^@@CODEBLOCK_(\d+)@@$/);
    if (cb) {
      if (inTable) { out.push("</tbody></table>"); inTable = false; }
      out.push(blocks[Number(cb[1])]);
      continue;
    }
    if (/^\|.*\|$/.test(line.trim())) {
      const cells = line.trim().slice(1, -1).split("|").map((c) => c.trim());
      if (cells.every((c) => /^[-:]+$/.test(c))) continue;
      if (!inTable) {
        out.push(`<table><thead><tr>${cells.map((c) => `<th>${inline(c)}</th>`).join("")}</tr></thead><tbody>`);
        inTable = true;
      } else {
        out.push(`<tr>${cells.map((c) => `<td>${inline(c)}</td>`).join("")}</tr>`);
      }
      continue;
    }
    if (inTable) { out.push("</tbody></table>"); inTable = false; }
    if (/^#### /.test(line)) out.push(`<h4>${inline(line.slice(5))}</h4>`);
    else if (/^### /.test(line)) out.push(`<h3>${inline(line.slice(4))}</h3>`);
    else if (/^## /.test(line)) out.push(`<h2>${inline(line.slice(3))}</h2>`);
    else if (/^# /.test(line)) out.push(`<h1>${inline(line.slice(2))}</h1>`);
    else if (/^> /.test(line)) out.push(`<blockquote>${inline(line.slice(2))}</blockquote>`);
    else if (/^---+$/.test(line.trim())) out.push("<hr>");
    else if (line.trim() === "") out.push("");
    else out.push(`<p>${inline(line)}</p>`);
  }
  if (inTable) out.push("</tbody></table>");
  return out.join("\n").replace(/@@CODEBLOCK_(\d+)@@/g, (_, idx) => blocks[Number(idx)]);
}

document.addEventListener("DOMContentLoaded", async () => {
  const { aiExportPrintPayload: data } = await chrome.storage.local.get("aiExportPrintPayload");
  if (!data) return;
  document.title = data.title;
  document.getElementById("docTitle").textContent = data.title;
  document.getElementById("docMeta").textContent = `平台：${data.platform} · 匯出時間：${data.created} · 來源：${data.url}`;

  const container = document.getElementById("content");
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
  document.getElementById("btnDlMd").addEventListener("click", () => {
    const blob = new Blob([data.rawMd], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${data.safeName}.md`;
    a.click();
    URL.revokeObjectURL(url);
  });
});
