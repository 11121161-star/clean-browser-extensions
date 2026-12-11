// park.js — 休眠佔位頁。只做一件事：記住原本網址，等你撳一下還原。
// 刻意唔用任何 extension API，所以呢版係一個徹底無權限嘅靜態頁。

(function () {
  var p = new URLSearchParams(location.search);
  var url = p.get("u") || "";
  var title = p.get("t") || "";

  // 只准 http/https，防止 javascript: 之類經網址參數塞入嚟
  var safe = /^https?:\/\//i.test(url) ? url : "";

  document.getElementById("title").textContent = title || (safe ? "已休眠" : "網址無效");
  document.getElementById("url").textContent = safe || url;
  if (title) document.title = "💤 " + title;

  var btn = document.getElementById("restore");
  if (!safe) {
    btn.disabled = true;
    btn.textContent = "無法還原";
    return;
  }

  function restore(e) {
    if (e) e.preventDefault();
    location.replace(safe);
  }

  btn.addEventListener("click", restore);
  document.body.addEventListener("click", restore);
  document.addEventListener("keydown", function (e) {
    if (e.key === "Enter" || e.key === " ") restore(e);
  });
})();
